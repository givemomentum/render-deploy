import * as core from '@actions/core'
import {AxiosError} from 'axios'

import {DeploymentState, GitHubService} from './github.service'
import {Seconds, wait} from './helpers/wait.helper'
import {
  RenderDeployStatus,
  RenderErrorResponse,
  RenderService
} from './render.service'

// About a minute of failed status checks before giving up.
const MAX_NETWORK_ERRORS_IN_A_ROW = 6

export default class Action {
  async run(): Promise<void> {
    try {
      const serviceId = core.getInput('service_id', {required: true})
      const apiKey = core.getInput('api_key', {required: true})
      const clearCache = core.getBooleanInput('clear_cache')
      const waitDeploy = core.getBooleanInput('wait_deploy')
      const deployCurrentWorkflowCommit = core.getBooleanInput(
        'deploy_current_workflow_commit'
      )

      const createGithubDeployment = core.getBooleanInput('github_deployment')
      const githubToken = core.getInput('github_token')
      const environment = core.getInput('deployment_environment')
      const sentryReleaseEnv = core.getInput('sentry_release_env')
      const imageUrl = core.getInput('image_url')

      const [owner, repo] = (process.env.GITHUB_REPOSITORY as string).split('/')
      const ref = process.env.GITHUB_REF as string

      const renderService = new RenderService({apiKey, serviceId})
      const githubService = new GitHubService({githubToken, owner, repo})

      if (sentryReleaseEnv) {
        await renderService.setEnvVar({
          SENTRY_RELEASE: core.getInput('sentry_release_env')
        })
      }

      const deployId = await renderService.triggerDeploy({
        clearCache,
        commitId: deployCurrentWorkflowCommit
          ? process.env.GITHUB_SHA
          : undefined,
        imageUrl: imageUrl || undefined
      })
      let serviceUrl = ''
      let deploymentId = 0

      if (createGithubDeployment) {
        deploymentId = await githubService.createDeployment(ref, environment)
        serviceUrl = await renderService.getServiceUrl()
        await githubService.createDeploymentStatus(
          deploymentId,
          waitDeploy ? DeploymentState.IN_PROGRESS : DeploymentState.SUCCESS,
          waitDeploy ? undefined : serviceUrl
        )
      }

      if (waitDeploy) {
        let waitStatus = true
        let currentDeployStatus = RenderDeployStatus.CREATED
        let networkErrorsInARow = 0

        core.info('Waiting for deploy successful status.')

        while (waitStatus) {
          // Any status not listed here fails, including ones Render adds later.
          const inProgressStatuses = [
            RenderDeployStatus.CREATED,
            RenderDeployStatus.QUEUED,
            RenderDeployStatus.BUILD_IN_PROGRESS,
            RenderDeployStatus.UPDATE_IN_PROGRESS,
            RenderDeployStatus.PRE_DEPLOY_IN_PROGRESS
          ]

          await wait(Seconds.TEN)
          let status: RenderDeployStatus
          try {
            status = await renderService.verifyDeployStatus(deployId)
          } catch (error) {
            // No response means the request never got an answer, such as a
            // reset socket; the deploy itself may still be fine.
            if (!(error instanceof AxiosError) || error.response) throw error
            networkErrorsInARow++
            if (networkErrorsInARow >= MAX_NETWORK_ERRORS_IN_A_ROW) throw error
            core.warning(
              `Deploy status check failed (${error.message}). Checking again.`
            )
            continue
          }
          networkErrorsInARow = 0

          if (status === RenderDeployStatus.LIVE) {
            if (createGithubDeployment) {
              await githubService.createDeploymentStatus(
                deploymentId,
                DeploymentState.SUCCESS,
                serviceUrl
              )
            }
            waitStatus = false
            return core.info(`The service has been deployed.`)
          }

          if (!inProgressStatuses.includes(status)) {
            if (createGithubDeployment) {
              await githubService.createDeploymentStatus(
                deploymentId,
                DeploymentState.FAILURE
              )
            }
            return core.setFailed(`The deploy exited with status: ${status}.`)
          }

          if (status !== currentDeployStatus) {
            core.info(`Deploy status: ${status}.`)
            currentDeployStatus = status
          }
        }
      }
    } catch (error) {
      if (error instanceof AxiosError && error.response?.status) {
        const status = error.response.status

        return core.setFailed(
          RenderErrorResponse[status as keyof typeof RenderErrorResponse] ||
            'Unexpected error'
        )
      }
      if (error instanceof Error) return core.setFailed(error.message)
    }
  }
}
