import { supabase } from './supabase'

/** Chama uma função do servidor e devolve o JSON, com a mensagem de erro em português quando houver. */
export async function callFunction<T = Record<string, unknown>>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const msg = ctx ? await ctx.json().then((j) => j.message).catch(() => null) : null
    throw new Error(msg ?? error.message)
  }
  if (data && data.ok === false) throw new Error(data.message ?? 'Erro')
  return data as T
}
