import {useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import {Paperclip,Download,Send} from 'lucide-react';
import {dateTime,errorMessage,isManager} from '../services/domain';
import type {Attachment,Profile,Task} from '../services/domain';
import {requireSupabase} from '../services/supabase';
import {downloadAttachment} from '../services/attachments';
import {fileTypes,safeLink,validateDeliverable} from '../services/deliverableValidation';
const bucket='journeyfx-task-files';
type Deliverable={id:string;kind:'instruction'|'submission';author_id:string;description:string;links:string[];files:Attachment[];created_at:string};
export default function TaskDeliverables({task,profile,onSaved}:{task:Task;profile:Profile;onSaved:()=>Promise<void>}){
 const manager=isManager(profile.role);const canSend=manager?['Pending','In Progress','In Review'].includes(task.status):profile.role==='pic'&&['Pending','In Progress'].includes(task.status);
 const [items,setItems]=useState<Deliverable[]>([]),[description,setDescription]=useState(''),[linkText,setLinkText]=useState(''),[files,setFiles]=useState<File[]>([]),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState('');
 async function load(){const {data,error}=await requireSupabase().from('task_deliverables').select('id,kind,author_id,description,links,files,created_at').eq('task_id',task.id).order('created_at',{ascending:false}).order('id',{ascending:false});if(error)throw error;setItems((data??[]) as Deliverable[]);}
 useEffect(()=>{void load().catch(e=>setError(errorMessage(e))).finally(()=>setLoading(false));},[task.id]);
 async function submit(e:FormEvent){e.preventDefault();if(busy||loading||!canSend)return;setBusy(true);setError('');const uploaded:Attachment[]=[];let committed=false;
   try{const draft=validateDeliverable(description,linkText,files);const client=requireSupabase();const id=crypto.randomUUID();
     for(const f of files){const ext=f.name.split('.').pop()?.toLowerCase()??'';const path=`${task.id}/${profile.id}/${id}/${crypto.randomUUID()}.${ext}`;const {error}=await client.storage.from(bucket).upload(path,f,{contentType:fileTypes[ext],upsert:false});if(error)throw error;uploaded.push({path,name:f.name});}
     const {error}=await client.from('task_deliverables').insert({id,task_id:task.id,kind:manager?'instruction':'submission',...draft,files:uploaded});if(error)throw error;committed=true;
     setDescription('');setLinkText('');setFiles([]);await onSaved();
   }catch(e){if(!committed&&uploaded.length){try{await requireSupabase().storage.from(bucket).remove(uploaded.map(f=>f.path));}catch{/* Best-effort cleanup; RLS protects committed files. */}}setError(committed?'Hasil tersimpan, tetapi refresh gagal. Muat ulang halaman.':errorMessage(e));}finally{setBusy(false);}
 }
 async function download(f:Attachment){setError('');try{await downloadAttachment(bucket,f);}catch(e){setError(errorMessage(e));}}
 return <section className="detailhistory jfx-deliverables"><h3>Instructions & deliverables</h3><p className="small">Lampiran Management dan hasil kerja PIC disimpan dalam riwayat task.</p>
 {loading?<p>Memuat riwayat...</p>:items.length===0?<p className="small">Belum ada lampiran atau hasil pekerjaan.</p>:items.map(x=><article key={x.id} className="jfx-delivery"><div className="spread"><strong>{x.kind==='instruction'?'Management instructions':'PIC submission'}</strong><span className="small">{dateTime(x.created_at)}</span></div><p className="small">{x.author_id===profile.id?'Anda':x.kind==='instruction'?'Management':'PIC'}</p>{x.description&&<p className="jfx-delivery-text">{x.description}</p>}{x.links.filter(safeLink).map(l=><a className="jfx-delivery-link" href={l} key={l} target="_blank" rel="noopener noreferrer">{l}</a>)}{x.files.map(f=><button key={f.path} type="button" onClick={()=>void download(f)}><Download size={14}/>{f.name}</button>)}</article>)}
 {canSend&&<form onSubmit={submit} className="jfx-delivery-form"><h3>{manager?'Add instruction / attachment':'Submit work result'}</h3><label>{manager?'Instruksi tambahan':'Deskripsi hasil pekerjaan'}<textarea rows={4} maxLength={10000} value={description} onChange={e=>setDescription(e.target.value)} disabled={busy} placeholder="Jelaskan detail pekerjaan..."/></label><label>Link (satu per baris)<textarea rows={3} value={linkText} onChange={e=>setLinkText(e.target.value)} disabled={busy} placeholder="https://..."/></label><label><Paperclip size={15}/> File pendukung (maks. 5 × 20 MB)<input key={files.length===0?'empty':'selected'} type="file" multiple accept=".pdf,.docx,.xlsx,.pptx,.png,.jpg,.jpeg,.webp,.mp4,.zip,.txt,.csv" disabled={busy} onChange={e=>setFiles(Array.from(e.target.files??[]))}/></label>{files.map((f,i)=><div key={`${i}-${f.name}`} className="spread"><span className="small">{f.name}</span><button type="button" disabled={busy} onClick={()=>setFiles(old=>old.filter((_,j)=>j!==i))}>Remove</button></div>)}<p className="small">Isi minimal satu jenis hasil. {manager?'Instruksi tidak mengubah status.':'Status menjadi In Review; hanya Management yang menyelesaikan task.'}</p><button type="submit" className="primary" disabled={busy||loading}><Send size={15}/>{busy?'Uploading / saving…':manager?'Save instructions':'Submit for review'}</button></form>}
 {error&&<p role="alert" className="errorbox">{error}</p>}</section>;
}
