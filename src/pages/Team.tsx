import {useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {PageHead,Empty,Modal,Progress} from '../components/ui';
import {websiteName} from '../services/branding';
import {metrics,averageProgress,isManager} from '../services/domain';
import type {DailyJobdesk,Member,Profile,Workspace} from '../services/domain';

const picOrder = ['ara','jimmy','ari','depri','nathan'];
const picRank = new Map(picOrder.map((id,index)=>[id,index]));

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

export default function Team({data,profile}:{data:Workspace;profile:Profile}) {
  const nav = useNavigate();
  const [selectedId,setSelectedId] = useState<string|null>(null);
  const manager = isManager(profile.role);
  const active = data.members.filter(m=>m.is_active);
  const lead = active.find(m=>m.organization_role==='Lead MIB Broker');
  const pics = active.filter(m=>m!==lead).sort((a,b)=>(picRank.get(a.id)??99)-(picRank.get(b.id)??99));
  const selected = active.find(m=>m.id===selectedId);
  const openTasks = (member:Member)=>nav(`/tasks?pic=${encodeURIComponent(member.id)}`);

  return <>
    <PageHead title="Team & PIC" sub={manager?'Pembagian tanggung jawab dan panduan kerja harian tim.':'Profil dan tanggung jawab Anda.'}>
      <button onClick={()=>nav('/daily-tasks')}>Buka Daily Tasks</button>
    </PageHead>
    <div className="panel org-board">
      <div className="org-top"><h2>{websiteName}</h2></div>
      {lead&&<>
        <div className="org-lead">
          <div className="org-lead-info">
            <div className="org-role">{lead.organization_role}</div>
            <h2>{lead.name}</h2>
            <p>{lead.jobdesk.join(' · ')}</p>
          </div>
          <div className="org-lead-actions">
            <span className="small">{data.tasks.filter(t=>t.pic_id===lead.id).length} tugas</span>
            {lead.daily_jobdesk&&<button onClick={()=>setSelectedId(lead.id)}>Jobdesk harian</button>}
            <button onClick={()=>openTasks(lead)}>Lihat tugas</button>
          </div>
        </div>
        {pics.length>0&&<div className="org-connector"/>}
      </>}
      {pics.length>0&&<div className="org-management">
        <div className="org-group-title">
          <h2>{manager?'PIC aktif':'Jobdesk Anda'}</h2>
          {manager&&<p>{pics.length} PIC dalam akses Anda</p>}
        </div>
        <div className="org-grid">{pics.map(member=>{
          const tasks = data.tasks.filter(task=>task.pic_id===member.id);
          const summary = metrics(tasks);
          return <article className="org-card" key={member.id}>
            <h2>{member.name}</h2>
            <div className="org-role">{[member.organization_role,member.division].filter(Boolean).join(' · ')}</div>
            <div className="org-rule"/>
            <ul>{member.jobdesk.map((duty,index)=><li key={index}>{duty}</li>)}</ul>
            {member.education_responsibility&&<div className="org-education">
              <span className="overline">Edukasi</span><p>{member.education_responsibility}</p>
            </div>}
            <div className="org-stats">
              <div><strong>{summary.total}</strong><span>Tugas</span></div>
              <div><strong>{summary.completed}</strong><span>Selesai</span></div>
              <div><strong>{summary.late}</strong><span>Terlambat</span></div>
            </div>
            <Progress value={averageProgress(tasks)}/>
            {member.daily_jobdesk&&<button className="daily-jobdesk-button" aria-label={`Jobdesk harian ${member.name}`} onClick={()=>setSelectedId(member.id)}>Jobdesk harian</button>}
            <button onClick={()=>openTasks(member)}>Lihat tugas</button>
          </article>;
        })}</div>
        {manager&&<div className="org-shared"><span className="overline">Edukasi bersama</span><p>Seluruh PIC membagikan edukasi sesuai bidang masing-masing; Ari menjadi koordinator utama.</p></div>}
      </div>}
      {!active.length&&<Empty/>}
    </div>
    {manager&&data.members.some(m=>!m.is_active)&&<div className="panel pad">
      <h2>Arsip anggota</h2><p>{data.members.filter(m=>!m.is_active).map(m=>m.name).join(', ')}</p>
    </div>}
    {selected?.daily_jobdesk&&<Modal title={`Jobdesk harian · ${selected.name}`} onClose={()=>setSelectedId(null)}>
      <JobdeskDetails guide={selected.daily_jobdesk}/>
    </Modal>}
  </>;
}
