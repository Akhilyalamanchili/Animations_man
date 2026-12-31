import {execFileSync} from 'node:child_process'
import {unlinkSync,mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {networkInterfaces} from 'node:os'
import {isIPv4} from 'node:net'
import {X509Certificate} from 'node:crypto'
import {preview} from 'vite'

const addresses=process.argv.slice(2)
if(!addresses.length){
  for(const entry of Object.values(networkInterfaces()).flat()){
    if(entry.family==='IPv4' && !entry.internal) addresses.push(entry.address)
  }
}
if(!addresses.length || !addresses.every(isIPv4)) throw Error('Provide a LAN IPv4 address with npm run https -- <IP>')
process.umask(0o077)
const dir='.motion-tls'
mkdirSync(dir,{recursive:true,mode:0o700})
const file=name=>dir+'/'+name
const read=name=>readFileSync(file(name))
const openssl=(args,input)=>execFileSync('openssl',args,{cwd:dir,input})
const ips=['127.0.0.1',...addresses]
const cert=existsSync(file('server.pem')) && new X509Certificate(read('server.pem'))
if(!cert || !existsSync(file('server.key')) || !existsSync(file('motion-root.crt')) ||
   Date.parse(cert.validTo)<Date.now()+86400000 || !ips.every(ip=>cert.checkIP(ip))){
  // Discard the signing key immediately after issuance. A new address requires a new trust setup.
  const root=openssl(['genpkey','-algorithm','EC','-pkeyopt','ec_paramgen_curve:P-256'])
  writeFileSync(file('issuer.key'),root,{flag:'wx'})
  try{
    openssl(['req','-new','-x509','-key','issuer.key','-days','365','-subj','/CN=Motion Shelf Local CA',
      '-addext','basicConstraints=critical,CA:TRUE,pathlen:0','-addext','keyUsage=critical,keyCertSign,cRLSign',
      '-out','motion-root.crt'])
    openssl(['req','-new','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-noenc',
      '-keyout','server.key','-subj','/CN=localhost','-out','server.csr'])
    writeFileSync(file('extensions'),[
      'basicConstraints=critical,CA:FALSE','keyUsage=critical,digitalSignature','extendedKeyUsage=serverAuth',
      'subjectAltName=DNS:localhost,IP:::1,'+ips.map(ip=>'IP:'+ip).join(',')
    ].join('\n'))
    openssl(['x509','-req','-in','server.csr','-CA','motion-root.crt','-CAkey','issuer.key',
      '-days','180','-extfile','extensions','-out','server.pem'])
  }finally{ unlinkSync(file('issuer.key')) }
}
console.log('Trust only',file('motion-root.crt'),'on client PCs. SHA-256:',new X509Certificate(read('motion-root.crt')).fingerprint256)
const server=await preview({preview:{host:'0.0.0.0',port:8443,strictPort:false,
  https:{key:read('server.key'),cert:read('server.pem')}}})
server.printUrls()
