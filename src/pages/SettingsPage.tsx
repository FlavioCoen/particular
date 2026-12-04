import { useEffect, useState } from 'react'
import {
  Building2,
  Check,
  CreditCard,
  Database,
  Download,
  HardDrive,
  ImagePlus,
  Info,
  Percent,
  RefreshCw,
  Save,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react'
import { SUMUP_3K_20K_FEES, SUMUP_UP_TO_3K_FEES } from '../db/db'
import { useDataQuery } from '../data/hooks'
import {
  countClients,
  countProducts,
  countQuotes,
  getSettings,
  saveSettings,
} from '../data/repo'
import { dataMode } from '../data/store'
import type { Company, Settings } from '../db/types'
import {
  clearAllData,
  downloadBackup,
  importBackup,
} from '../lib/backup'
import { useConfirm } from '../lib/confirm'
import {
  APP_VERSION,
  checkAppVersion,
  installApp,
  updateAppNow,
  usePwaState,
} from '../lib/pwa'
import {
  dateTimeBR,
  formatCnpjCpf,
  formatPhone,
  nowIso,
  onlyDigits,
  safeNumber,
} from '../lib/format'
import { decimal } from '../lib/format'
import {
  Button,
  Card,
  CardHeader,
  Field,
  Input,
  PageHeader,
  Textarea,
} from '../components/ui'

interface SettingsDraft {
  company: Company
  defaults: {
    taxPct: string
    marginPct: string
    hourlyRate: string
    shippingFee: string
    validityDays: string
    cardFees: string[]
  }
}

function toDraft(settings: Settings): SettingsDraft {
  return {
    company: { ...settings.company },
    defaults: {
      taxPct: String(settings.defaults.taxPct),
      marginPct: String(settings.defaults.marginPct),
      hourlyRate: String(settings.defaults.hourlyRate),
      shippingFee: String(settings.defaults.shippingFee),
      validityDays: String(settings.defaults.validityDays),
      cardFees: Array.from({ length: 12 }, (_, index) =>
        String(settings.defaults.cardFees?.[index] ?? 0),
      ),
    },
  }
}

async function resizeLogo(file: File, maxSize = 400): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Escolha um arquivo de imagem (PNG, JPG ou WebP).')
  }
  if (file.size > 6 * 1024 * 1024) {
    throw new Error('A imagem é muito grande (máximo 6 MB).')
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'))
    reader.readAsDataURL(file)
  })

  return new Promise<string>((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(image.width, image.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      const context = canvas.getContext('2d')
      if (!context) {
        resolve(dataUrl)
        return
      }
      context.imageSmoothingEnabled = true
      context.imageSmoothingQuality = 'high'
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      resolve(canvas.toDataURL('image/png'))
    }
    image.onerror = () => reject(new Error('Arquivo de imagem inválido.'))
    image.src = dataUrl
  })
}

export default function SettingsPage() {
  const confirm = useConfirm()
  const settings = useDataQuery(getSettings, [])
  const productCount = useDataQuery(countProducts, [])
  const quoteCount = useDataQuery(countQuotes, [])
  const clientCount = useDataQuery(countClients, [])
  const pwa = usePwaState()

  const [draft, setDraft] = useState<SettingsDraft | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [importing, setImporting] = useState(false)
  const [lastBackup, setLastBackup] = useState<string | null>(() =>
    localStorage.getItem('orcamentos:lastBackup'),
  )
  const [storage, setStorage] = useState<{
    usage: number
    quota: number
  } | null>(null)

  useEffect(() => {
    let active = true
    if (navigator.storage?.estimate) {
      navigator.storage.estimate().then((estimate) => {
        if (!active) return
        setStorage({
          usage: estimate.usage ?? 0,
          quota: estimate.quota ?? 0,
        })
      }).catch(() => {
        /* estimativa indisponível */
      })
    }
    return () => {
      active = false
    }
  }, [])

  if (!settings) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-sm text-slate-500">Carregando configurações…</p>
      </div>
    )
  }

  const current = draft ?? toDraft(settings)

  function patchCompany(values: Partial<Company>) {
    setDraft((state) => {
      const base = state ?? toDraft(settings!)
      return { ...base, company: { ...base.company, ...values } }
    })
  }

  function patchDefaults(values: Partial<SettingsDraft['defaults']>) {
    setDraft((state) => {
      const base = state ?? toDraft(settings!)
      return { ...base, defaults: { ...base.defaults, ...values } }
    })
  }

  async function handleSave() {
    setError('')
    setMessage('')
    const company = current.company
    if (!company.name.trim()) {
      setError('Informe o nome da empresa.')
      return
    }
    const taxPct = safeNumber(current.defaults.taxPct)
    const marginPct = safeNumber(current.defaults.marginPct)
    if (taxPct < 0 || taxPct >= 100) {
      setError('O imposto estimado deve ficar entre 0% e 99%.')
      return
    }
    const cardFees = Array.from({ length: 12 }, (_, index) =>
      Math.max(0, safeNumber(current.defaults.cardFees[index])),
    )
    if (cardFees.some((fee) => fee >= 100)) {
      setError('As taxas do cartão devem ficar entre 0% e 99%.')
      return
    }

    setSaving(true)
    try {
      const next: Settings = {
        id: 'app',
        company: {
          name: company.name.trim(),
          document: company.document.trim(),
          phone: onlyDigits(company.phone),
          email: company.email.trim(),
          address: company.address.trim(),
          logo: company.logo,
        },
        defaults: {
          taxPct,
          marginPct,
          hourlyRate: Math.max(0, safeNumber(current.defaults.hourlyRate)),
          shippingFee: Math.max(0, safeNumber(current.defaults.shippingFee)),
          validityDays: Math.max(
            1,
            Math.round(safeNumber(current.defaults.validityDays, 7)),
          ),
          cardFees,
          categories: settings?.defaults.categories ?? [],
        },
        updatedAt: nowIso(),
      }
      await saveSettings(next)
      setDraft(toDraft(next))
      setMessage('Configurações salvas.')
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Não foi possível salvar.',
      )
    } finally {
      setSaving(false)
    }
  }

  async function handleLogo(file: File | undefined) {
    if (!file) return
    setError('')
    try {
      const logo = await resizeLogo(file)
      patchCompany({ logo })
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Não foi possível usar a imagem.',
      )
    }
  }

  async function handleExport() {
    setError('')
    setMessage('')
    try {
      await downloadBackup()
      const stamp = nowIso()
      localStorage.setItem('orcamentos:lastBackup', stamp)
      setLastBackup(stamp)
      setMessage('Backup exportado.')
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Não foi possível exportar.',
      )
    }
  }

  async function handleImport(file: File | undefined) {
    if (!file) return
    const confirmed = await confirm({
      title: 'Importar backup',
      confirmLabel: 'Importar',
      message: `Importar este backup?\n\nTodos os dados atuais ${
        dataMode === 'cloud' ? 'da sua conta' : 'deste navegador'
      } serão substituídos.`,
    })
    if (!confirmed) return
    setImporting(true)
    setError('')
    setMessage('')
    try {
      await importBackup(file)
      window.location.reload()
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Backup inválido.',
      )
      setImporting(false)
    }
  }

  async function handleClear() {
    const first = await confirm({
      title: 'Apagar todos os dados',
      confirmLabel: 'Continuar',
      tone: 'primary',
      message:
        dataMode === 'cloud'
          ? 'Apagar todos os dados da sua conta?\n\nProdutos, clientes, veículos, orçamentos e configurações serão excluídos.'
          : 'Apagar todos os dados deste navegador?\n\nProdutos, clientes, veículos e orçamentos serão excluídos.',
    })
    if (!first) return
    const second = await confirm({
      title: 'Confirmar exclusão',
      confirmLabel: 'Apagar tudo',
      message:
        'Tem certeza? Esta ação não pode ser desfeita. Exporte um backup antes se precisar.',
    })
    if (!second) return
    await clearAllData()
    window.location.reload()
  }

  const storageUsage = storage
    ? `${(storage.usage / 1024 / 1024).toFixed(2)} MB usados${
        storage.quota
          ? ` de ${(storage.quota / 1024 / 1024 / 1024).toFixed(1)} GB disponíveis`
          : ''
      }`
    : 'Calculando…'

  return (
    <div className="space-y-6">
      <PageHeader
        title="Configurações"
        subtitle="Dados da empresa, padrões de cálculo e backup."
        actions={
          <Button onClick={handleSave} disabled={saving}>
            <Save className="h-4 w-4" />
            {saving ? 'Salvando…' : 'Salvar configurações'}
          </Button>
        }
      />

      {message ? (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <Check className="h-4 w-4" />
          {message}
        </div>
      ) : null}
      {error ? (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <Info className="h-4 w-4" />
          {error}
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Card>
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-slate-400" />
                  Dados da empresa
                </span>
              }
              description="Aparecem no orçamento impresso (PDF). A logo entra no topo do documento."
            />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <Field label="Nome / razão social" required>
                <Input
                  value={current.company.name}
                  onChange={(event) =>
                    patchCompany({ name: event.target.value })
                  }
                  placeholder="Ex.: Studio Film Instalações"
                />
              </Field>
              <Field label="CPF / CNPJ">
                <Input
                  value={current.company.document}
                  onChange={(event) =>
                    patchCompany({ document: event.target.value })
                  }
                  onBlur={() =>
                    patchCompany({
                      document: formatCnpjCpf(current.company.document),
                    })
                  }
                  placeholder="Opcional"
                />
              </Field>
              <Field label="Telefone / WhatsApp">
                <Input
                  value={formatPhone(current.company.phone)}
                  onChange={(event) =>
                    patchCompany({ phone: onlyDigits(event.target.value) })
                  }
                  placeholder="(11) 99999-9999"
                  inputMode="tel"
                />
              </Field>
              <Field label="E-mail">
                <Input
                  type="email"
                  value={current.company.email}
                  onChange={(event) =>
                    patchCompany({ email: event.target.value })
                  }
                  placeholder="contato@empresa.com"
                />
              </Field>
              <Field label="Endereço" className="sm:col-span-2">
                <Textarea
                  value={current.company.address}
                  onChange={(event) =>
                    patchCompany({ address: event.target.value })
                  }
                  placeholder="Rua, número, bairro, cidade — UF"
                />
              </Field>
              <div className="sm:col-span-2">
                <p className="text-xs font-medium text-slate-700">Logo</p>
                <div className="mt-2 flex flex-wrap items-center gap-4">
                  {current.company.logo ? (
                    <img
                      src={current.company.logo}
                      alt="Logo da empresa"
                      className="h-16 max-w-40 rounded-lg border border-slate-200 bg-white object-contain p-2"
                    />
                  ) : (
                    <div className="flex h-16 w-28 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-slate-400">
                      <ImagePlus className="h-5 w-5" />
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg bg-white px-3 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-200 hover:bg-slate-50">
                      <Upload className="h-3.5 w-3.5" />
                      Escolher imagem
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(event) =>
                          handleLogo(event.target.files?.[0])
                        }
                      />
                    </label>
                    {current.company.logo ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => patchCompany({ logo: null })}
                        className="text-red-500 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remover
                      </Button>
                    ) : null}
                  </div>
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  PNG com fundo transparente rende melhor. A imagem é reduzida
                  para até 400 px e fica junto do backup. Depois de escolher,
                  clique em <strong>Salvar configurações</strong> para aplicar no
                  PDF.
                </p>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <Percent className="h-4 w-4 text-slate-400" />
                  Padrões de cálculo
                </span>
              }
              description="Imposto estimado e valores usados nos orçamentos."
            />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <Field
                label="Imposto estimado (%)"
                hint="Usado somente na análise interna do orçamento."
              >
                <Input
                  type="number"
                  min="0"
                  max="99"
                  step="0.5"
                  value={current.defaults.taxPct}
                  onChange={(event) =>
                    patchDefaults({ taxPct: event.target.value })
                  }
                />
              </Field>
              <Field
                label="Valor da hora (R$)"
                hint="Sugestão para serviços por hora."
              >
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={current.defaults.hourlyRate}
                  onChange={(event) =>
                    patchDefaults({ hourlyRate: event.target.value })
                  }
                />
              </Field>
              <Field
                label="Deslocamento padrão (R$)"
                hint="Sugestão preenchida em novos orçamentos."
              >
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={current.defaults.shippingFee}
                  onChange={(event) =>
                    patchDefaults({ shippingFee: event.target.value })
                  }
                />
              </Field>
              <Field
                label="Validade padrão (dias)"
                hint="Tempo que o orçamento vale."
              >
                <Input
                  type="number"
                  min="1"
                  step="1"
                  value={current.defaults.validityDays}
                  onChange={(event) =>
                    patchDefaults({ validityDays: event.target.value })
                  }
                />
              </Field>
              <div className="rounded-lg border border-brand-100 bg-brand-50/60 p-3 text-xs text-brand-800 sm:col-span-2">
                <p className="font-medium">Como o preço do produto funciona</p>
                <p className="mt-1">
                  No cadastro do item você informa o <strong>custo</strong> e o{' '}
                  <strong>preço de venda</strong>. O sistema mostra o lucro em
                  reais e o lucro % sobre a venda. O imposto acima é apenas uma
                  estimativa para a análise interna do orçamento.
                </p>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-slate-400" />
                  Taxas do cartão
                </span>
              }
              description="Juros cobrados pela administradora em cada quantidade de parcelas."
            />
            <div className="p-5">
              <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                <span className="text-[11px] font-medium text-slate-600">
                  Preencher tabela SumUp (Na hora · Visa/Master):
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    patchDefaults({
                      cardFees: SUMUP_3K_20K_FEES.map((value) => String(value)),
                    })
                    setError('')
                    setMessage(
                      'Taxas SumUp (R$ 3 mil a R$ 20 mil) preenchidas. Clique em "Salvar configurações" para gravar.',
                    )
                  }}
                >
                  R$ 3 mil a R$ 20 mil
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    patchDefaults({
                      cardFees: SUMUP_UP_TO_3K_FEES.map((value) =>
                        String(value),
                      ),
                    })
                    setError('')
                    setMessage(
                      'Taxas SumUp (até R$ 3 mil) preenchidas. Clique em "Salvar configurações" para gravar.',
                    )
                  }}
                >
                  Até R$ 3 mil
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {current.defaults.cardFees.map((fee, index) => (
                  <Field key={index} label={`${index + 1}x (%)`}>
                    <Input
                      type="number"
                      min="0"
                      max="99"
                      step="0.01"
                      value={fee}
                      onChange={(event) =>
                        patchDefaults({
                          cardFees: current.defaults.cardFees.map(
                            (currentFee, currentIndex) =>
                              currentIndex === index
                                ? event.target.value
                                : currentFee,
                          ),
                        })
                      }
                      placeholder="0,00"
                    />
                  </Field>
                ))}
              </div>
              <p className="mt-3 rounded-lg border border-brand-100 bg-brand-50/60 px-3 py-2 text-[11px] text-brand-800">
                No orçamento, ao escolher cartão e as parcelas, o total é
                recalculado automaticamente. O checkbox{' '}
                <strong>Repassar juros do cartão ao cliente</strong> liga ou
                desliga o repasse. O PDF do cliente mostra somente a forma de
                pagamento — nunca a taxa ou os juros.
              </p>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <Database className="h-4 w-4 text-slate-400" />
                  Backup
                </span>
              }
              description="Leve seus dados para outro navegador ou celular."
            />
            <div className="space-y-3 p-5">
              <Button className="w-full" variant="secondary" onClick={handleExport}>
                <Download className="h-4 w-4" />
                Exportar backup (.json)
              </Button>
              <label className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">
                <Upload className="h-4 w-4" />
                {importing ? 'Importando…' : 'Importar backup'}
                <input
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  disabled={importing}
                  onChange={(event) => handleImport(event.target.files?.[0])}
                />
              </label>
              <p className="text-xs text-slate-500">
                A importação substitui todos os dados atuais.
              </p>
              {lastBackup ? (
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
                  Último backup exportado: {dateTimeBR(lastBackup)}
                </p>
              ) : null}
              <div className="border-t border-slate-100 pt-3">
                <Button
                  variant="ghost"
                  className="w-full text-red-600 hover:bg-red-50"
                  onClick={handleClear}
                >
                  <Trash2 className="h-4 w-4" />
                  Apagar todos os dados
                </Button>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <HardDrive className="h-4 w-4 text-slate-400" />
                  Armazenamento
                </span>
              }
            />
            <div className="space-y-3 p-5 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-slate-500">Modo</span>
                <span className="text-xs font-medium text-slate-700">
                  {dataMode === 'cloud' ? 'Nuvem (Supabase)' : 'Este navegador'}
                </span>
              </div>
              {dataMode === 'local' ? (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500">Uso</span>
                  <span className="text-xs font-medium text-slate-700">
                    {storageUsage}
                  </span>
                </div>
              ) : null}
              <div className="border-t border-slate-100 pt-3">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-slate-50 p-2">
                    <p className="text-base font-semibold text-slate-900">
                      {quoteCount ?? 0}
                    </p>
                    <p className="text-[10px] text-slate-500">orçamentos</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2">
                    <p className="text-base font-semibold text-slate-900">
                      {productCount ?? 0}
                    </p>
                    <p className="text-[10px] text-slate-500">itens</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2">
                    <p className="text-base font-semibold text-slate-900">
                      {clientCount ?? 0}
                    </p>
                    <p className="text-[10px] text-slate-500">clientes</p>
                  </div>
                </div>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-slate-400" />
                  Aplicativo no celular
                </span>
              }
              description="Instale na tela inicial e mantenha o app sempre atualizado."
            />
            <div className="space-y-3 p-5 text-sm">
              <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                <span className="text-slate-500">Versão atual</span>
                <span className="font-mono font-semibold text-slate-800">
                  v{pwa.appVersion}
                </span>
              </div>

              {pwa.updateAvailable ? (
                <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                  Nova versão disponível ({pwa.latestVersion}). Toque abaixo para atualizar.
                </p>
              ) : null}

              {pwa.canInstall && !pwa.isStandalone ? (
                <Button
                  type="button"
                  variant="primary"
                  className="w-full"
                  onClick={async () => {
                    const accepted = await installApp()
                    if (accepted) {
                      setError('')
                      setMessage('Aplicativo instalado na tela inicial!')
                    }
                  }}
                >
                  <Smartphone className="h-4 w-4" />
                  Instalar aplicativo no celular
                </Button>
              ) : null}

              <Button
                type="button"
                variant={pwa.updateAvailable ? 'primary' : 'secondary'}
                className="w-full"
                disabled={pwa.updating}
                onClick={() => void updateAppNow()}
              >
                <RefreshCw
                  className={`h-4 w-4 ${pwa.updating ? 'animate-spin' : ''}`}
                />
                {pwa.updating
                  ? 'Atualizando…'
                  : `Atualizar aplicativo (v${pwa.appVersion})`}
              </Button>

              <Button
                type="button"
                variant="ghost"
                className="w-full text-xs"
                disabled={pwa.checking}
                onClick={async () => {
                  const res = await checkAppVersion()
                  setError('')
                  if (res.updateAvailable) {
                    setMessage(
                      `Nova versão v${res.latestVersion} encontrada! Clique em Atualizar aplicativo.`,
                    )
                  } else {
                    setMessage(
                      `Você já está na versão mais recente (v${pwa.appVersion}).`,
                    )
                  }
                }}
              >
                {pwa.checking ? 'Verificando versão…' : 'Verificar atualizações'}
              </Button>

              {pwa.isStandalone ? (
                <p className="text-xs font-medium text-emerald-700">
                  ✓ Executando como aplicativo instalado.
                </p>
              ) : pwa.isIos ? (
                <p className="text-xs leading-relaxed text-slate-500">
                  No iPhone/iPad (Safari): toque em{' '}
                  <strong className="text-slate-700">Compartilhar</strong> e depois
                  em <strong className="text-slate-700">Adicionar à Tela de Início</strong>.
                </p>
              ) : !pwa.canInstall ? (
                <p className="text-xs leading-relaxed text-slate-500">
                  No Android (Chrome): toque no menu{' '}
                  <strong className="text-slate-700">⋮</strong> do navegador e escolha{' '}
                  <strong className="text-slate-700">Instalar aplicativo</strong> ou{' '}
                  <strong className="text-slate-700">Adicionar à tela inicial</strong>.
                </p>
              ) : null}
            </div>
          </Card>

          <Card className="bg-slate-900 p-5 text-white">
            <p className="text-sm font-semibold">Sobre este app</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              {dataMode === 'cloud'
                ? `Versão ${APP_VERSION} · dados salvos na sua conta, protegidos por login. Exporte um backup de vez em quando por segurança.`
                : `Versão ${APP_VERSION} · dados salvos no IndexedDB deste navegador. Limpar os dados do site apaga tudo — mantenha um backup atualizado.`}
            </p>
            <p className="mt-3 text-[11px] text-slate-500">
              Padrões atuais: imposto estimado{' '}
              {decimal(safeNumber(current.defaults.taxPct), 1)}% · validade{' '}
              {current.defaults.validityDays} dia(s) ·{' '}
              {current.defaults.cardFees.filter(
                (fee) => safeNumber(fee) > 0,
              ).length}{' '}
              parcela(s) com juros cadastrados
            </p>
          </Card>
        </div>
      </div>

      <div className="sticky bottom-20 z-20 flex justify-end lg:static">
        <div className="w-full rounded-xl border border-brand-200/80 bg-white/95 p-2 shadow-lg backdrop-blur sm:w-auto sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none">
          <Button
            onClick={handleSave}
            disabled={saving}
            className="w-full sm:w-auto"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Salvando…' : 'Salvar configurações'}
          </Button>
        </div>
      </div>
    </div>
  )
}
