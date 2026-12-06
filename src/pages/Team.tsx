import {useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {ArrowUpRight,Briefcase,ChevronDown,Users,CheckCircle2,Clock,AlertCircle,Search} from 'lucide-react';
import {PageHead,Empty,Modal,Progress} from '../components/ui';
import {metrics,averageProgress,isManager} from '../services/domain';
import type {DailyJobdesk,Workspace,Profile,Member} from '../services/domain';
import {websiteName} from '../services/branding';
import './TeamV3.css';

const order=['ara','jimmy','ari','depri','nathan'];
function JobdeskDetails({guide}:{guide:DailyJobdesk}) {
  return <div className="daily-jobdesk">
    <p>{guide.objective}</p>
    <section>
      <h3>Checklist harian</h3>
      <ol className="daily-jobdesk-checklist">
        {guide.checklist.map(({time,activity,output})=><li key={activity}>
          <span className="small">{time}</span>
          <p>{activity}</p>
          <p className="daily-jobdesk-output"><strong>Output:</strong> {output}</p>
        </li>)}
      </ol>
    </section>
    <section>
      <h3>KPI dan standar kerja</h3>
      <dl>{guide.indicators.map(({name,target})=><div key={name}><dt>{name}</dt><dd>{target}</dd></div>)}</dl>
    </section>
    <section>
      <h3>Laporan harian</h3>
      <p>{guide.report}</p>
      <p className="small">Format laporan tim: tanggal, PIC, aktivitas dan target, realisasi dan bukti, kendala, tindak lanjut, serta status (Done / Progress / Blocked).</p>
    </section>
    <section>
      <h3>Koordinasi dan serah terima</h3>
      <p>{guide.handover}</p>
    </section>
  </div>;
}

export default function Team({data,profile}:{data:Workspace;profile:Profile}){
  const nav=useNavigate();
  const manager=isManager(profile.role);
  const [query,setQuery]=useState('');
  const [selectedId,setSelectedId]=useState<string|null>(null);
  const [expanded,setExpanded]=useState<string[]>([]);
  const active=data.members.filter(m=>m.is_active);
  const selected=active.find(m=>m.id===selectedId);
  const openTasks=(member:Member)=>nav('/tasks?pic='+encodeURIComponent(member.id));
  const lead=active.find(m=>m.organization_role==='Lead MIB Broker');
  const pics=active.filter(m=>m.organization_role!=='Lead MIB Broker').sort((a,b)=>(order.indexOf(a.id)===-1?99:order.indexOf(a.id))-(order.indexOf(b.id)===-1?99:order.indexOf(b.id)));
  const shown=pics.filter(m=>[m.name,m.division,...m.jobdesk].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const stats=(m:Member)=>metrics(data.tasks.filter(t=>t.pic_id===m.id));
  const total=metrics(data.tasks);
  return <div className="team-v3">
    <PageHead title={manager?'People & responsibilities':'My responsibilities'} sub="Tanggung jawab yang jelas, kolaborasi yang fleksibel.">
      <button type="button" onClick={()=>nav('/daily-tasks')}>Buka Daily Tasks</button>
    </PageHead>
    <section className="tv3-intro">
      <div><div className="overline">{websiteName} · People / Process / Progress</div><h2>{manager?'One team. Shared direction.':profile.full_name}</h2><p>{manager?'PIC setara dengan koordinasi strategis Lead MIB.':'Fokus pada pekerjaan, hasil dan tanggung jawab Anda.'}</p></div>
      <div className="tv3-summary"><div><Users size={17}/><strong>{pics.length}</strong><span>PIC dalam akses</span></div><div><Briefcase size={17}/><strong>{total.total}</strong><span>Tasks</span></div><div><CheckCircle2 size={17}/><strong>{total.completed}</strong><span>Completed</span></div></div>
    </section>
    {lead&&<section className="panel tv3-lead"><div className="tv3-person"><span className="tv3-avatar">{lead.initials}</span><div><div className="overline">Lead MIB Broker</div><h2>{lead.name}</h2><p>{lead.jobdesk.join(' · ')}</p></div></div><div className="org-lead-actions">{lead.daily_jobdesk&&<button type="button" onClick={()=>setSelectedId(lead.id)}>Jobdesk harian</button>}<button type="button" onClick={()=>openTasks(lead)}>View tasks <ArrowUpRight size={15}/></button></div></section>}
    <div className="tv3-heading"><div><h2>{manager?'Management team':'Job description'}</h2><p>{manager?'Tanggung jawab utama, bukan batas kolaborasi.':'Ruang lingkup pekerjaan Anda.'}</p></div><label className="tv3-search"><Search size={16}/><input aria-label="Cari PIC atau jobdesk" placeholder="Cari PIC / jobdesk" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
    <div className="tv3-grid">{shown.map(m=>{
      const tasks=data.tasks.filter(t=>t.pic_id===m.id),k=stats(m),open=expanded.includes(m.id);
      const projects=data.projects.filter(p=>p.pic_id===m.id&&p.is_active);
      return <article className="panel tv3-card" key={m.id}>
        <div className="tv3-person"><span className="tv3-avatar">{m.initials}</span><div><h2>{m.name}</h2><span className="tv3-role">{[m.organization_role,m.division].filter(Boolean).join(' · ')}</span></div></div>
        <div className="tv3-stats"><div><Briefcase size={15}/><strong>{k.total}</strong><span>Total</span></div><div><Clock size={15}/><strong>{k.active}</strong><span>Active</span></div><div><CheckCircle2 size={15}/><strong>{k.completed}</strong><span>Done</span></div><div><AlertCircle size={15}/><strong>{k.late}</strong><span>Late</span></div></div>
        <div><div className="small">Average progress</div><Progress value={averageProgress(tasks)}/></div>
        <div className="tv3-detail"><button type="button" className="tv3-expand" aria-expanded={open} onClick={()=>setExpanded(prev=>open?prev.filter(id=>id!==m.id):[...prev,m.id])}><span>Responsibilities · {m.jobdesk.length}</span><ChevronDown size={16} className={open?'tv3-rotate':''}/></button>
          <ul>{(open?m.jobdesk:m.jobdesk.slice(0,3)).map((job,i)=><li key={i}>{job}</li>)}</ul>
          {!open&&m.jobdesk.length>3&&<span className="small">+{m.jobdesk.length-3} lainnya</span>}
          {open&&<><div className="overline">Edukasi</div><p>{m.education_responsibility||'—'}</p><div className="overline">Projects</div><p>{projects.map(p=>p.name).join(' · ')||'—'}</p></>}
        </div>
        {m.daily_jobdesk&&<button type="button" className="daily-jobdesk-button" aria-label={`Jobdesk harian ${m.name}`} onClick={()=>setSelectedId(m.id)}>Jobdesk harian</button>}
        <button type="button" className="tv3-view" onClick={()=>openTasks(m)}>View tasks <ArrowUpRight size={15}/></button>
      </article>;
    })}</div>
    {!shown.length&&<Empty text="Tidak ada PIC yang cocok dalam akses Anda."/>}
    {manager&&<section className="panel tv3-shared"><Users size={20}/><div><h2>Shared responsibilities</h2><p>Seluruh PIC dapat membantu pekerjaan lintas divisi melalui penugasan Management. Ari mengoordinasikan edukasi bersama. Hak akses tetap mengikuti penugasan database.</p></div></section>}
    {manager&&data.members.some(m=>!m.is_active)&&<details className="panel tv3-archive"><summary>Archived members</summary><p>{data.members.filter(m=>!m.is_active).map(m=>m.name).join(', ')}</p></details>}
    {selected?.daily_jobdesk&&<Modal title={`Jobdesk harian · ${selected.name}`} onClose={()=>setSelectedId(null)}>
      <JobdeskDetails guide={selected.daily_jobdesk}/>
    </Modal>}
  </div>;
}
