const pending=new Map();
let sequence=0;
window.AdventNativeReply=(id,result)=>{
  const call=pending.get(id);
  if(!call) return;
  pending.delete(id);
  call(result);
};
export const nativeHost=!!(window.AdventAndroid?.request || window.webkit?.messageHandlers?.api);
export const canSetServer=!!(window.AdventAndroid || window.webkit?.messageHandlers?.server);
export function chooseServer() {
  if(window.AdventAndroid) window.AdventAndroid.changeServer();
  else window.webkit?.messageHandlers?.server?.postMessage(null);
}
export async function nativeRequest(path,method,body,token,signal) {
  signal?.throwIfAborted();
  const payload={path,method,body:body===undefined?'':JSON.stringify(body),token:token||''};
  let result;
  if(window.AdventAndroid?.request) {
    result=await new Promise((resolve,reject)=>{
      const id=String(++sequence);
      const abort=()=>{pending.delete(id);reject(signal.reason);};
      signal?.addEventListener('abort',abort,{once:true});
      pending.set(id,result=>{
        signal?.removeEventListener('abort',abort);
        resolve(result);
      });
      try {window.AdventAndroid.request(id,JSON.stringify(payload));}
      catch(error) {
        signal?.removeEventListener('abort',abort);
        pending.delete(id);reject(error);
      }
    });
  } else {
    result=await window.webkit.messageHandlers.api.postMessage(payload);
    signal?.throwIfAborted();
  }
  if(!result?.status) throw new TypeError('Netzwerk nicht erreichbar');
  return {
    status:result.status,ok:result.status>=200&&result.status<300,
    json:async()=>JSON.parse(result.body)
  };
}
