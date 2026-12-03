import { useCallback, useEffect, useState } from 'react'
import {
  Loader2,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import type { Profile, ProfileStatus } from '../auth/types'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  StatCard,
} from '../components/ui'
import { supabase } from '../lib/supabase'
import { useConfirm } from '../lib/confirm'
import { formatPhone, dateBR } from '../lib/format'
import { whatsappLink } from '../lib/whatsapp'

const STATUS_META: Record<ProfileStatus, { label: string; badge: string }> = {
  pending: {
    label: 'Pendente',
    badge: 'bg-amber-50 text-amber-700 ring-amber-200',
  },
  active: {
    label: 'Ativo',
    badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  },
  blocked: {
    label: 'Bloqueado',
    badge: 'bg-red-50 text-red-700 ring-red-200',
  },
}

const ORDER: Record<ProfileStatus, number> = {
  pending: 0,
  active: 1,
  blocked: 2,
}

/** Link do WhatsApp avisando que o acesso foi liberado. */
function approvalLink(profile: Profile): string | null {
  if (profile.status !== 'active') return null
  const firstName = (profile.name ?? '').trim().split(/\s+/)[0] ?? ''
  const message = `Olá${firstName ? ` ${firstName}` : ''}! Seu acesso ao sistema de orçamentos foi liberado. Entre com seu e-mail e senha.`
  return whatsappLink(profile.phone ?? '', message)
}

/** Botão/atalho para abrir a conversa no WhatsApp. */
function WhatsAppButton({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-50 px-3 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200 transition hover:bg-emerald-100 sm:h-8"
    >
      <MessageCircle className="h-3.5 w-3.5" />
      Avisar
    </a>
  )
}

export default function AdminUsersPage() {
  const confirm = useConfirm()
  const { user } = useAuth()
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!supabase) {
      setError('Supabase não configurado.')
      setLoading(false)
      return
    }
    setError('')
    const { data, error: fetchError } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false })
    if (fetchError) {
      setError(fetchError.message)
      setLoading(false)
      return
    }
    const list = ((data as Profile[] | null) ?? []).sort((a, b) => {
      const byStatus = ORDER[a.status] - ORDER[b.status]
      if (byStatus !== 0) return byStatus
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    })
    setProfiles(list)
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function updateStatus(profile: Profile, status: ProfileStatus) {
    if (!supabase) return
    if (status === 'blocked') {
      const confirmed = await confirm({
        title: 'Bloquear acesso',
        confirmLabel: 'Bloquear',
        message: `Bloquear o acesso de ${profile.email ?? profile.name ?? 'este usuário'}?\n\nA pessoa perde o acesso imediatamente.`,
      })
      if (!confirmed) return
    }
    setBusyId(profile.id)
    setError('')
    const { error: updateError } = await supabase
      .from('profiles')
      .update({ status })
      .eq('id', profile.id)
    setBusyId(null)
    if (updateError) {
      setError(updateError.message)
      return
    }
    await load()
  }

  const pending = profiles.filter((profile) => profile.status === 'pending').length
  const active = profiles.filter((profile) => profile.status === 'active').length
  const blocked = profiles.filter((profile) => profile.status === 'blocked').length

  return (
    <div className="space-y-6">
      <PageHeader
        title="Usuários"
        subtitle="Aprove, bloqueie ou reative o acesso de cada loja."
        actions={
          <Button variant="secondary" onClick={() => void load()} disabled={loading}>
            <RefreshCw className="h-4 w-4" />
            Atualizar
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Aguardando aprovação"
          value={pending}
          hint="Precisam da sua liberação"
          icon={<Users className="h-4 w-4" />}
          tone="amber"
        />
        <StatCard
          label="Ativos"
          value={active}
          hint="Usando o sistema"
          icon={<UserCheck className="h-4 w-4" />}
          tone="emerald"
        />
        <StatCard
          label="Bloqueados"
          value={blocked}
          hint="Sem acesso"
          icon={<UserX className="h-4 w-4" />}
          tone="slate"
        />
      </div>

      {error ? (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      ) : null}

      <Card className="overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center gap-2 px-6 py-14 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Carregando usuários…
          </div>
        ) : profiles.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="Nenhum usuário ainda"
            description="Quando alguém criar uma conta, ela aparece aqui para aprovação."
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-brand-200 bg-brand-100 text-xs uppercase tracking-wide text-brand-700">
                  <th className="px-5 py-3 font-medium">Usuário</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Papel</th>
                  <th className="px-5 py-3 font-medium">Cadastro</th>
                  <th className="px-5 py-3 text-right font-medium">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-100/80">
                {profiles.map((profile) => {
                  const meta = STATUS_META[profile.status]
                  const isSelf = profile.id === user?.id
                  const isOwner = profile.role === 'owner'
                  const canManage = !isSelf && !isOwner
                  const isBusy = busyId === profile.id
                  const waLink = approvalLink(profile)
                  return (
                    <tr
                      key={profile.id}
                      className="align-top odd:bg-white even:bg-brand-50/50 hover:bg-brand-100/60"
                    >
                      <td className="px-5 py-4">
                        <p className="font-medium text-slate-900">
                          {profile.name?.trim() || profile.email || 'Sem nome'}
                          {isSelf ? (
                            <span className="ml-2 text-xs font-normal text-slate-400">
                              (você)
                            </span>
                          ) : null}
                        </p>
                        <p className="text-xs text-slate-500">
                          {profile.company_name?.trim() || '—'}
                        </p>
                        <p className="text-xs text-slate-400">
                          {profile.email || '—'}
                        </p>
                        {profile.phone ? (
                          <p className="text-xs text-slate-400">
                            {formatPhone(profile.phone)}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-5 py-4">
                        <Badge className={meta.badge}>{meta.label}</Badge>
                      </td>
                      <td className="px-5 py-4">
                        {isOwner ? (
                          <Badge className="bg-brand-50 text-brand-700 ring-brand-200">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Admin
                          </Badge>
                        ) : (
                          <span className="text-xs text-slate-500">Loja</span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-slate-600">
                        {dateBR(profile.created_at)}
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {!canManage ? (
                            <span className="text-xs text-slate-400">—</span>
                          ) : isBusy ? (
                            <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                          ) : (
                            <>
                              {profile.status === 'pending' ? (
                                <Button
                                  size="sm"
                                  variant="success"
                                  onClick={() => void updateStatus(profile, 'active')}
                                >
                                  <UserCheck className="h-3.5 w-3.5" />
                                  Aprovar
                                </Button>
                              ) : profile.status === 'active' ? (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => void updateStatus(profile, 'blocked')}
                                >
                                  <UserX className="h-3.5 w-3.5" />
                                  Bloquear
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="success"
                                  onClick={() => void updateStatus(profile, 'active')}
                                >
                                  <UserCheck className="h-3.5 w-3.5" />
                                  Reativar
                                </Button>
                              )}
                              {waLink ? <WhatsAppButton href={waLink} /> : null}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

            <div className="divide-y divide-brand-100/80 md:hidden">
              {profiles.map((profile) => {
                const meta = STATUS_META[profile.status]
                const isSelf = profile.id === user?.id
                const isOwner = profile.role === 'owner'
                const canManage = !isSelf && !isOwner
                const isBusy = busyId === profile.id
                const waLink = approvalLink(profile)
                return (
                  <div key={profile.id} className="px-4 py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">
                          {profile.name?.trim() || profile.email || 'Sem nome'}
                          {isSelf ? (
                            <span className="ml-2 text-xs font-normal text-slate-400">
                              (você)
                            </span>
                          ) : null}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {profile.company_name?.trim() || '—'}
                        </p>
                        <p className="truncate text-xs text-slate-400">
                          {profile.email || '—'}
                        </p>
                        {profile.phone ? (
                          <p className="truncate text-xs text-slate-400">
                            {formatPhone(profile.phone)}
                          </p>
                        ) : null}
                      </div>
                      <Badge className={meta.badge}>{meta.label}</Badge>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        {isOwner ? (
                          <Badge className="bg-brand-50 text-brand-700 ring-brand-200">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Admin
                          </Badge>
                        ) : (
                          <span>Loja</span>
                        )}
                        <span>· {dateBR(profile.created_at)}</span>
                      </div>
                      {canManage ? (
                        isBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                        ) : (
                          <>
                            {profile.status === 'pending' ? (
                              <Button
                                size="sm"
                                variant="success"
                                onClick={() => void updateStatus(profile, 'active')}
                              >
                                <UserCheck className="h-3.5 w-3.5" />
                                Aprovar
                              </Button>
                            ) : profile.status === 'active' ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => void updateStatus(profile, 'blocked')}
                              >
                                <UserX className="h-3.5 w-3.5" />
                                Bloquear
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="success"
                                onClick={() => void updateStatus(profile, 'active')}
                              >
                                <UserCheck className="h-3.5 w-3.5" />
                                Reativar
                              </Button>
                            )}
                            {waLink ? <WhatsAppButton href={waLink} /> : null}
                          </>
                        )
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </Card>

      <p className="text-xs text-slate-500">
        O bloqueio vale na hora: as regras do banco recusam qualquer leitura ou
        gravação de quem não está ativo. Depois de aprovar, use{' '}
        <strong>Avisar</strong> para mandar a liberação no WhatsApp — o número
        vem do cadastro.
      </p>
    </div>
  )
}
