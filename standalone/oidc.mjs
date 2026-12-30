import * as oauth from 'oauth4webapi'
import { RequestError } from './storage.mjs'

const flowCookie = '__Host-files_oidc'
const flowSeconds = 5 * 60
const requestOptions = { signal: () => AbortSignal.timeout(10_000) }
export const oidcStart = '/v1/auth/oidc/start'
export const oidcCallback = '/v1/auth/oidc/callback'

function transactionCookie(value, lifetime) {
	return `${flowCookie}=${value}; Max-Age=${lifetime}; Path=/; HttpOnly; Secure; SameSite=Lax`
}

export function redirect(response, target) {
	response.writeHead(303, { Location: target })
	response.end()
}

export function createOidc({ issuer, clientId, clientSecret } = {}, publicUrl, required = false) {
	if (!required && !issuer && !clientId && !clientSecret)
		return null
	if (!issuer || !clientId || !clientSecret || !publicUrl)
		throw new Error('OIDC requires FILES_OIDC_ISSUER, FILES_OIDC_CLIENT_ID, FILES_OIDC_CLIENT_SECRET and FILES_PUBLIC_ORIGIN.')
	const issuerUrl = URL.parse(issuer)
	if (issuerUrl?.protocol !== 'https:' || issuerUrl.username || issuerUrl.password || issuerUrl.search || issuerUrl.hash)
		throw new Error('Set FILES_OIDC_ISSUER to the HTTPS issuer URL shown by your OIDC provider.')

	const callbackUrl = new URL(oidcCallback, publicUrl)
	const client = { client_id: clientId }
	const flows = new Map()
	let metadata

	function discover() {
		metadata ??= oauth.discoveryRequest(issuerUrl, requestOptions)
			.then(response => oauth.processDiscoveryResponse(issuerUrl, response))
			.catch((error) => {
				metadata = undefined
				throw error
			})
		return metadata
	}

	return {
		async start(url, response) {
			const returnTo = url.searchParams.get('returnTo')
			const fragment = returnTo?.startsWith('#/') && returnTo.length <= 4096 ? new URL(returnTo, publicUrl).hash : ''
			const as = await discover().catch(() => null)
			const authorizationUrl = URL.parse(as?.authorization_endpoint)
			if (authorizationUrl?.protocol !== 'https:' || authorizationUrl.username || authorizationUrl.password)
				return redirect(response, `/?oidc=unavailable${fragment}`)

			const verifier = oauth.generateRandomCodeVerifier()
			const state = oauth.generateRandomState()
			const nonce = oauth.generateRandomNonce()
			const challenge = await oauth.calculatePKCECodeChallenge(verifier)
			const browserKey = oauth.generateRandomState()
			const now = Date.now()
			for (const [key, flow] of flows) {
				if (flow.expires <= now)
					flows.delete(key)
			}
			if (flows.size >= 512)
				throw new RequestError(429, 'Too many sign-in attempts. Try again in a few minutes.')
			flows.set(browserKey, { verifier, state, nonce, fragment, expires: now + flowSeconds * 1000 })

			for (const [name, value] of Object.entries({
				client_id: clientId,
				redirect_uri: callbackUrl.href,
				response_type: 'code',
				scope: 'openid profile',
				code_challenge: challenge,
				code_challenge_method: 'S256',
				state,
				nonce,
			}))
				authorizationUrl.searchParams.set(name, value)
			response.appendHeader('Set-Cookie', transactionCookie(browserKey, flowSeconds))
			redirect(response, authorizationUrl.href)
		},
		async finish(url, request, response, signIn) {
			const browserKey = /(?:^|;\s*)__Host-files_oidc=([\w-]{43})(?:;|$)/.exec(request.headers.cookie || '')?.[1]
			const flow = flows.get(browserKey)
			if (!flow || flow.expires <= Date.now() || url.searchParams.getAll('state').length !== 1 || url.searchParams.get('state') !== flow.state)
				return redirect(response, '/?oidc=failed')

			flows.delete(browserKey)
			response.appendHeader('Set-Cookie', transactionCookie('', 0))
			try {
				const as = await discover()
				const authenticate = as.token_endpoint_auth_methods_supported?.includes('client_secret_post')
					? oauth.ClientSecretPost(clientSecret)
					: oauth.ClientSecretBasic(clientSecret)
				const parameters = oauth.validateAuthResponse(as, client, url.searchParams, flow.state)
				const tokenResponse = await oauth.authorizationCodeGrantRequest(as, client, authenticate, parameters, callbackUrl.href, flow.verifier, requestOptions)
				const tokens = await oauth.processAuthorizationCodeResponse(as, client, tokenResponse, { expectedNonce: flow.nonce, requireIdToken: true })
				await oauth.validateApplicationLevelSignature(as, tokenResponse, requestOptions)
				const { preferred_username: username } = oauth.getValidatedIdTokenClaims(tokens)
				signIn(typeof username === 'string' && username.trim() ? username.slice(0, 100) : 'OIDC user')
			} catch {
				return redirect(response, `/?oidc=failed${flow.fragment}`)
			}
			redirect(response, `/${flow.fragment}`)
		},
	}
}
