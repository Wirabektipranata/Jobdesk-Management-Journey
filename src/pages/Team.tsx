import {useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {ArrowUpRight,Briefcase,ChevronDown,Users,CheckCircle2,Clock,AlertCircle,Search} from 'lucide-react';
import {PageHead,Empty,Progress} from '../components/ui';
import {metrics,averageProgress,isManager} from '../services/domain';
import type {Workspace,Profile,Member} from '../services/domain';
import './TeamV3.css';

const order=['ara','jimmy','ari','depri','nathan'];
export default function Team({data,profile}:{data:Workspace;profile:Profile}){
  const nav=useNavigate();
  const manager=isManager(profile.role);
  const [query,setQuery]=useState('');
  const [expanded,setExpanded]=useState<string[]>([]);
  const active=data.members.filter(m=>m.is_active);
  const lead=active.find(m=>m.organization_role==='Lead MIB Broker');
  const pics=active.filter(m=>m.organization_role!=='Lead MIB Broker').sort((a,b)=>(order.indexOf(a.id)===-1?99:order.indexOf(a.id))-(order.indexOf(b.id)===-1?99:order.indexOf(b.id)));
  const shown=pics.filter(m=>[m.name,m.division,...m.jobdesk].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const stats=(m:Member)=>metrics(data.tasks.filter(t=>t.pic_id===m.id));
  const total=metrics(data.tasks);
  return <div className="team-v3">
    <PageHead title={manager?'People & responsibilities':'My responsibilities'} sub="Tanggung jawab yang jelas, kolaborasi yang fleksibel."/>
    <section className="tv3-intro">
      <div><div className="overline">JourneyFX · People / Process / Progress</div><h2>{manager?'One team. Shared direction.':profile.full_name}</h2><p>{manager?'Lima PIC setara dengan koordinasi strategis Lead MIB.':'Fokus pada pekerjaan, hasil dan tanggung jawab Anda.'}</p></div>
      <div className="tv3-summary"><div><Users size={17}/><strong>{pics.length}</strong><span>PIC dalam akses</span></div><div><Briefcase size={17}/><strong>{total.total}</strong><span>Tasks</span></div><div><CheckCircle2 size={17}/><strong>{total.completed}</strong><span>Completed</span></div></div>
    </section>
    {lead&&<section className="panel tv3-lead"><div className="tv3-person"><span className="tv3-avatar">{lead.initials}</span><div><div className="overline">Lead MIB Broker</div><h2>{lead.name}</h2><p>{lead.jobdesk.join(' · ')}</p></div></div><button onClick={()=>nav('/tasks?pic='+encodeURIComponent(lead.id))}>View tasks <ArrowUpRight size={15}/></button></section>}
    <div className="tv3-heading"><div><h2>{manager?'Management team':'Job description'}</h2><p>{manager?'Tanggung jawab utama, bukan batas kolaborasi.':'Ruang lingkup pekerjaan Anda.'}</p></div><label className="tv3-search"><Search size={16}/><input aria-label="Cari PIC atau jobdesk" placeholder="Cari PIC / jobdesk" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
    <div className="tv3-grid">{shown.map(m=>{
      const tasks=data.tasks.filter(t=>t.pic_id===m.id),k=stats(m),open=expanded.includes(m.id);
      const projects=data.projects.filter(p=>p.pic_id===m.id&&p.is_active);
      return <article className="panel tv3-card" key={m.id}>
        <div className="tv3-person"><span className="tv3-avatar">{m.initials}</span><div><h2>{m.name}</h2><span className="tv3-role">PIC · {m.division}</span></div></div>
        <div className="tv3-stats"><div><Briefcase size={15}/><strong>{k.total}</strong><span>Total</span></div><div><Clock size={15}/><strong>{k.active}</strong><span>Active</span></div><div><CheckCircle2 size={15}/><strong>{k.completed}</strong><span>Done</span></div><div><AlertCircle size={15}/><strong>{k.late}</strong><span>Late</span></div></div>
        <div><div className="small">Average progress</div><Progress value={averageProgress(tasks)}/></div>
        <div className="tv3-detail"><button type="button" className="tv3-expand" aria-expanded={open} onClick={()=>setExpanded(prev=>open?prev.filter(id=>id!==m.id):[...prev,m.id])}><span>Responsibilities · {m.jobdesk.length}</span><ChevronDown size={16} className={open?'tv3-rotate':''}/></button>
          <ul>{(open?m.jobdesk:m.jobdesk.slice(0,3)).map((job,i)=><li key={i}>{job}</li>)}</ul>
          {!open&&m.jobdesk.length>3&&<span className="small">+{m.jobdesk.length-3} lainnya</span>}
          {open&&<><div className="overline">Edukasi</div><p>{m.education_responsibility||'—'}</p><div className="overline">Projects</div><p>{projects.map(p=>p.name).join(' · ')||'—'}</p></>}
        </div>
        <button className="tv3-view" onClick={()=>nav('/tasks?pic='+encodeURIComponent(m.id))}>View tasks <ArrowUpRight size={15}/></button>
      </article>;
    })}</div>
    {!shown.length&&<Empty text="Tidak ada PIC yang cocok dalam akses Anda."/>}
    {manager&&<section className="panel tv3-shared"><Users size={20}/><div><h2>Shared responsibilities</h2><p>Seluruh PIC dapat membantu pekerjaan lintas divisi melalui penugasan Management. Ari mengoordinasikan edukasi bersama. Hak akses tetap mengikuti penugasan database.</p></div></section>}
    {manager&&data.members.some(m=>!m.is_active)&&<details className="panel tv3-archive"><summary>Archived members</summary><p>{data.members.filter(m=>!m.is_active).map(m=>m.name).join(', ')}</p></details>}
  </div>;
}
