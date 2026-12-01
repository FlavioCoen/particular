import { cn } from './ui'

/**
 * Logo da empresa do usuário logado.
 * Não renderiza nada quando a empresa ainda não enviou uma imagem.
 */
export function CompanyLogo({
  logo,
  name,
  className,
}: {
  logo?: string | null
  name?: string | null
  className?: string
}) {
  if (!logo) return null
  return (
    <img
      src={logo}
      alt={name ? `Logo de ${name}` : 'Logo da empresa'}
      className={cn('object-contain', className)}
      draggable={false}
    />
  )
}
