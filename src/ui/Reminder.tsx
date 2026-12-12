export function download(name:string, value:string, type='text/plain') {
  const url = URL.createObjectURL(new Blob([value],{type:type+';charset=utf-8'}));
  Object.assign(document.createElement('a'), {href:url,download:name}).click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
