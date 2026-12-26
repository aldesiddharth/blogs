import { jwtVerify, createRemoteJWKSet } from 'jose'
import { handle } from './api.js'
const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'))
async function verify(token, project) {
  const {payload:p} = await jwtVerify(token, keys, {
    issuer:'https://securetoken.google.com/'+project, audience:project,
    algorithms:['RS256'], requiredClaims:['exp','iat','sub','auth_time']
  })
  const now = Date.now()/1000
  if (!p.sub || p.iat>now || !(p.auth_time<=now) || p.firebase?.sign_in_provider!=='google.com' || !p.email_verified) throw Error()
  return p
}
export default {fetch:(request,env)=>handle(request,env,verify)}
