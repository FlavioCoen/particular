export type ProfileStatus = 'pending' | 'active' | 'blocked'

export type ProfileRole = 'owner' | 'user'

export interface Profile {
  id: string
  email: string | null
  phone: string | null
  name: string | null
  company_name: string | null
  status: ProfileStatus
  role: ProfileRole
  created_at: string
  updated_at: string
}

/** 'missing' = sessão existe, mas o perfil ainda não foi criado/consultado. */
export type AccountStatus = ProfileStatus | 'missing'
