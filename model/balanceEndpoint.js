// The direct endpoint carries an authenticated TLS stream inside WebSocket.
export const DEFAULT_BALANCE_API='https://genshin.cchanlan.dpdns.org'
export const DEFAULT_BALANCE_HOST=new URL(DEFAULT_BALANCE_API).hostname
export const DIRECT_BALANCE_API='http://cchanlan.dpdns.org:2536/genshin-api/v1/tunnel'
export const DIRECT_TLS_NAME='cchanlan.dpdns.org'
export const DIRECT_TLS_CA="-----BEGIN CERTIFICATE-----\nMIIB1jCCAXugAwIBAgIUEmZ21BDrN2VXGEB8kWl8g/ihNrEwCgYIKoZIzj0EAwIw\nHTEbMBkGA1UEAwwSY2NoYW5sYW4uZHBkbnMub3JnMB4XDTI2MTIwOTEzMzE1OVoX\nDTI4MTIwODEzMzE1OVowHTEbMBkGA1UEAwwSY2NoYW5sYW4uZHBkbnMub3JnMFkw\nEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEt/sZMiN9mBDB1Zcq8OiK0K4UyJRBbSts\nNctfDpm9OTu2jilwKitRXAIoq3fmBNhNYZXpspReEc1BGOyTL9f0LKOBmDCBlTAd\nBgNVHQ4EFgQU2mh+WG36A9ILtV+eCEKN6gC0ZxQwHwYDVR0jBBgwFoAU2mh+WG36\nA9ILtV+eCEKN6gC0ZxQwHQYDVR0RBBYwFIISY2NoYW5sYW4uZHBkbnMub3JnMA8G\nA1UdEwEB/wQFMAMBAf8wDgYDVR0PAQH/BAQDAgKEMBMGA1UdJQQMMAoGCCsGAQUF\nBwMBMAoGCCqGSM49BAMCA0kAMEYCIQCj49AmrQ/eOoY5YAnIIB1wehgXH17ES/CS\n1oV4wpoM+wIhAI4HVl419Y8OaFjN3Wn+XrqFBmnPBbywfPrihqufObl6\n-----END CERTIFICATE-----\n"
export function isDirectApi(value){
 try {const u=new URL(value),expected=new URL(DIRECT_BALANCE_API);return ['http:','ws:'].includes(u.protocol)&&u.hostname===expected.hostname&&u.port===expected.port&&u.pathname===expected.pathname&&!u.username&&!u.password&&!u.search&&!u.hash}catch{return false}
}
export function apiAddress(value){
 const u=new URL(value)
 if(u.protocol==='https:')u.protocol='wss:'
 if(u.protocol==='http:')u.protocol='ws:'
 const local=['localhost','127.0.0.1','[::1]'].includes(u.hostname)||/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname)
 if(!['ws:','wss:'].includes(u.protocol)||(u.protocol==='ws:'&&!local&&!isDirectApi(u.href))||u.username||u.password||u.search||u.hash)throw Error('API地址需使用HTTPS、局域网地址或已加密的IPv6备用入口')
 if(isDirectApi(u.href))return u.href
 if(u.pathname==='/')u.pathname='/v1/balance'
 if(u.pathname!=='/v1/balance')throw Error('API路径应为/v1/balance')
 return u.href
}
