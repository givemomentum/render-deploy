import {afterEach, describe, expect, jest, test} from '@jest/globals'
import axios, {AxiosInstance} from 'axios'

import {RenderService} from '../src/render.service'

describe('RenderService', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  describe('setEnvVar', () => {
    test('should update only the given variable', async () => {
      const client = {
        get: jest.fn(async () => ({data: []})),
        put: jest.fn(async () => ({data: {}}))
      }
      jest
        .spyOn(axios, 'create')
        .mockReturnValue(client as unknown as AxiosInstance)

      const service = new RenderService({apiKey: 'key', serviceId: 'id'})
      await service.setEnvVar({SENTRY_RELEASE: 'release'})

      expect(client.get).not.toHaveBeenCalled()
      expect(client.put).toHaveBeenCalledTimes(1)
      expect(client.put).toHaveBeenCalledWith('/env-vars/SENTRY_RELEASE', {
        value: 'release'
      })
    })
  })
})
