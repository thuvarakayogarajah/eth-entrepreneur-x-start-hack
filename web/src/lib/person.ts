import type { Person } from '@/demo/engine'

export type PersonForm = {
  age: string
  canton: string
  pregnant: boolean
  immunodeficient: boolean
  chronic: boolean
}

export const EMPTY_PERSON: PersonForm = { age: '', canton: '', pregnant: false, immunodeficient: false, chronic: false }

export function toPerson(f: PersonForm): Person {
  return { ...f, age: f.age === '' ? null : Number(f.age) }
}
