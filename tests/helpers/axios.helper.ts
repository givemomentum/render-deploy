import {AxiosError, AxiosRequestHeaders} from 'axios'

export function getAxiosError(status: number): AxiosError<{}, unknown> {
  return new AxiosError(undefined, undefined, undefined, undefined, {
    status,
    data: {},
    statusText: '',
    headers: {},
    config: {
      headers: {} as AxiosRequestHeaders
    }
  })
}

/** An error with no HTTP response, as axios raises when a socket resets. */
export function getNetworkError(): AxiosError<{}, unknown> {
  return new AxiosError('read ECONNRESET', 'ECONNRESET')
}
