import type { SecretStorage } from 'vscode'
import type { DeviceKeypair } from '../upstream/paseo/packages/client/src/device-auth'
import { parseDeviceKeypairJson, serializeDeviceKeypairJson } from '../upstream/paseo/packages/client/src/device-auth'

export interface Identity {
  serverId: string
  daemonPublicKeyB64: string
}
export interface Device extends Identity {
  credentialId: string
  key: DeviceKeypair
}

export function createCredentials(secrets: SecretStorage) {
  const name = (serverId: string) => `paseo.device.v1.${serverId}`
  let tail = Promise.resolve()
  function serial<T>(action: () => Promise<T>) {
    const task = tail.then(action)
    tail = task.then(
      () => {},
      () => {},
    )
    return task
  }
  return {
    get: (serverId: string) =>
      serial(async () => {
        const raw = await secrets.get(name(serverId))
        if (!raw)
          return
        const data = JSON.parse(raw)
        const key = parseDeviceKeypairJson(data.keys)
        if (
          !key
          || data.serverId !== serverId
          || typeof data.credentialId !== 'string'
          || !data.credentialId
          || typeof data.daemonPublicKeyB64 !== 'string'
          || !data.daemonPublicKeyB64
        ) {
          throw new Error('Invalid stored device')
        }
        return {
          serverId,
          daemonPublicKeyB64: data.daemonPublicKeyB64 as string,
          credentialId: data.credentialId as string,
          key,
        }
      }),
    save: (device: Device) =>
      serial(async () => {
        const { key, ...identity } = device
        await secrets.store(
          name(device.serverId),
          JSON.stringify({ ...identity, keys: serializeDeviceKeypairJson(key) }),
        )
      }),
    forget: (id: string) =>
      serial(async () => {
        await secrets.delete(name(id))
      }),
  }
}
