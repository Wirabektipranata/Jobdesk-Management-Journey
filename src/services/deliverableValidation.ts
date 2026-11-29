export const MAX_FILE_SIZE=20*1024*1024;
export const fileTypes:Record<string,string>={pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',mp4:'video/mp4',zip:'application/zip',txt:'text/plain',csv:'text/csv'};
export function safeLink(value:string):boolean {try {const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!!u.hostname&&!u.username&&!u.password&&!/\s/.test(value)&&value.length<=2048;}catch{return false;}}
export function validateDeliverable(description:string,linkText:string,files:readonly {name:string;size:number}[]){
 const text=description.trim();const links=[...new Set(linkText.split(/\r?\n/).map(x=>x.trim()).filter(Boolean))];
 if(text.length>10000)throw new Error('Deskripsi maksimum 10.000 karakter.');
 if(links.length>10||links.some(l=>!safeLink(l)))throw new Error('Gunakan maksimal 10 link HTTP/HTTPS yang valid, satu per baris.');
 if(files.length>5)throw new Error('Maksimal 5 file per pengiriman.');
 for(const f of files){const ext=f.name.split('.').pop()?.toLowerCase()??'';if(!Object.hasOwn(fileTypes,ext)||f.size<=0||f.size>MAX_FILE_SIZE||f.name.length>250)throw new Error(`File tidak didukung atau melebihi 20 MB: ${f.name}`);}
 if(!text&&!links.length&&!files.length)throw new Error('Isi minimal deskripsi, file, atau link.');
 return {description:text,links};
}
