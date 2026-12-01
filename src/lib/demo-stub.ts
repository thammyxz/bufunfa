// Usado no lugar de demo.ts fora do modo demonstração, para o app publicado não levar dados de exemplo.
export function createDemoClient(): never {
  throw new Error('Modo demonstração desligado')
}
