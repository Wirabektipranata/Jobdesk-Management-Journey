import {useEffect, useState} from 'react';
import type {FormEvent} from 'react';
import {useSearchParams} from 'react-router-dom';
import {Empty, Modal, PageHead} from '../components/ui';
import {getDailyTasks, getDailyTaskReports, saveDailyTask} from '../services/data';
import {dailyTaskStatusLabels, errorMessage, isManager, todayWib, validDate} from '../services/domain';
import type {Attachment, DailyJobdesk, DailyTaskEntry, DailyTaskReport, DailyTaskStatus, Member, Profile} from '../services/domain';
import {dailyResultBucket, saveDailyTaskResult} from '../services/dailyTaskResults';
import {downloadAttachment} from '../services/attachments';
import {safeLink} from '../services/deliverableValidation';

type DailyTask = DailyJobdesk['checklist'][number] & {entry?: DailyTaskEntry; retired?: boolean};
const statusClass: Record<DailyTaskStatus, string> = {
  pending: '',
  in_progress: 'blue',
  completed: 'green',
  blocked: 'red',
  skipped: 'muted',
};

function appliesWhenScheduled(time: string) {
  return /^(mingguan|sesuai\b|jika\b|sebelum rilis|sebelum live|sesi live|setelah sesi)/i.test(time);
}

function tasksForMember(member: Member, entries: DailyTaskEntry[], archived: boolean): DailyTask[] {
  if (archived) return entries.filter(entry => entry.pic_id === member.id)
    .map(entry => ({time: entry.scheduled_for, activity: entry.activity, output: entry.expected_output, entry}));
  const saved = new Map(entries.filter(entry => entry.pic_id === member.id)
    .map(entry => [entry.activity, entry]));
  const tasks = (member.daily_jobdesk?.checklist ?? []).map(item => {
    const entry = saved.get(item.activity);
    saved.delete(item.activity);
    return entry ? {...item, time: entry.scheduled_for, output: entry.expected_output, entry} : item;
  });
  return tasks.concat([...saved.values()].map(entry => ({
    time: entry.scheduled_for, activity: entry.activity, output: entry.expected_output, entry, retired: true,
  })));
}

function DailyTaskEditor({task, member, date, userId, resultsReady, onClose, onSaved}: {
  task: DailyTask;
  member: Member;
  date: string;
  userId: string;
  resultsReady: boolean;
  onClose: () => void;
  onSaved: (entry: DailyTaskEntry) => void;
}) {
  const [status, setStatus] = useState<DailyTaskStatus>(task.entry?.status ?? 'pending');
  const [note, setNote] = useState(task.entry?.note ?? '');
  const [link, setLink] = useState(task.entry?.result_link ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const entry = resultsReady
        ? await saveDailyTaskResult({date, picId: member.id, activity: task.activity, status, note: note.trim(),
          existing: task.entry, link: link.trim(), file, userId})
        : await saveDailyTask(date, member.id, task.activity, status, note.trim(), task.entry?.updated_at ?? null);
      onSaved(entry);
    } catch (problem) {
      setError(errorMessage(problem));
      setSaving(false);
    }
  }

  return <Modal title={`Update tugas · ${member.name}`} onClose={() => {if (!saving) onClose();}}>
    <form onSubmit={submit}>
      <p>{task.activity}</p>
      <p><strong>Output:</strong> {task.output}</p>
      <label>Status
        <select value={status} onChange={event => setStatus(event.target.value as DailyTaskStatus)} disabled={saving}>
          {Object.entries(dailyTaskStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label>Catatan hasil, bukti, atau kendala
        <textarea value={note} onChange={event => setNote(event.target.value)} maxLength={1000} disabled={saving}/>
      </label>
      {resultsReady && <fieldset className="daily-evidence-fields" disabled={saving}>
        <legend>Bukti hasil pekerjaan</legend>
        <label>Link hasil
          <input type="url" value={link} maxLength={2048} onChange={event => setLink(event.target.value)} placeholder="https://…"/>
        </label>
        <label>Unggah PDF atau video
          <input type="file" accept=".pdf,.mp4,.webm,.mov" onChange={event => setFile(event.target.files?.[0] ?? null)}/>
        </label>
        <p className="small">Maks. 20 MB per file. Untuk video yang lebih besar, gunakan link. Status Selesai memerlukan bukti hasil.</p>
      </fieldset>}
      {error && <p role="alert" className="errorbox">{error}</p>}
      <button className="primary" type="submit" disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan'}</button>
    </form>
  </Modal>;
}

function DailyBoard({date, today, members, profile}: {date: string; today: string; members: Member[]; profile: Profile}) {
  const [data, setData] = useState<Awaited<ReturnType<typeof getDailyTasks>>>();
  const [reports, setReports] = useState<DailyTaskReport[]>([]);
  const [error, setError] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const [request, setRequest] = useState(0);
  const [savedMessage, setSavedMessage] = useState('');
  const [editing, setEditing] = useState<{member: Member; task: DailyTask} | null>(null);

  useEffect(() => {
    let active = true;
    getDailyTasks(date).then(async result => {
      const archivedReports = result?.resultsReady && date < today ? await getDailyTaskReports(date) : [];
      if (active) {
        setReports(archivedReports);
        setData(result);
      }
    }).catch(problem => {
      if (active) setError(errorMessage(problem));
    });
    return () => {active = false;};
  }, [date, today, request]);

  async function download(file: Attachment) {
    setDownloadError('');
    try {
      await downloadAttachment(dailyResultBucket, file);
    } catch (problem) {
      setDownloadError(errorMessage(problem));
    }
  }

  if (error) return <section className="panel pad">
    <p role="alert" className="errorbox">{error}</p>
    <button onClick={() => {setError('');setData(undefined);setRequest(value => value + 1);}}>Muat ulang</button>
  </section>;
  if (data === undefined) return <p role="status" className="panel pad">Memuat progres tugas harian…</p>;

  const archived = Boolean(data?.resultsReady && date < today);
  const boards = members.map(member => ({member, tasks: tasksForMember(member, data?.entries ?? [], archived)}))
    .filter(({tasks}) => tasks.length > 0);
  const reportByPic = new Map(reports.map(report => [report.pic_id, report]));

  return <>
    {data === null && <p role="status" className="panel pad">Checklist bisa dilihat. Penyimpanan status tersedia setelah pembaruan database Daily Tasks.</p>}
    {data && !data.resultsReady && <p role="status" className="panel pad">Unggah bukti dan laporan nilai tersedia setelah pembaruan database Daily Tasks.</p>}
    {archived && <p className="small daily-task-feedback">Arsip laporan PIC · Nilai dihitung dari persentase tugas terjadwal yang selesai. Aktivitas berdasarkan agenda masuk hitungan saat dikerjakan.</p>}
    {downloadError && <p className="errorbox" role="alert">{downloadError}</p>}
    {savedMessage && <p className="green daily-task-feedback" role="status">{savedMessage}</p>}
    {!boards.length && <div className="panel"><Empty text={archived ? 'Belum ada arsip laporan pada tanggal ini.' : 'Belum ada checklist jobdesk pada profil yang dipilih.'}/></div>}
    {boards.map(({member, tasks}) => {
      const canEdit = data !== null && !archived && member.user_id === profile.id;
      const report = reportByPic.get(member.id);
      const scheduled = tasks.filter(task => {
        const status = task.entry?.status ?? 'pending';
        return status !== 'skipped' && (!appliesWhenScheduled(task.time) || status !== 'pending');
      });
      const completed = scheduled.filter(task => task.entry?.status === 'completed').length;

      return <section className="panel daily-task-board" key={member.id}>
        <div className="phead spread">
          <div><h2>{member.name}</h2><p>{member.division}</p></div>
          {archived ? <div className="daily-task-score">
            <strong>{report?.score != null ? `Nilai ${report.score}%` : 'Nilai —'}</strong>
            <span className="small">{report
              ? `${report.completed} dari ${report.scheduled} selesai · ${report.blocked} terhambat`
              : 'Belum ada nilai final'}</span>
          </div> : data !== null && <span className="small">{completed} dari {scheduled.length} selesai</span>}
        </div>
        <ul className="daily-task-list">
          {tasks.map(task => {
            const status = task.entry?.status ?? 'pending';
            return <li key={task.activity}>
              <div>
                <div className="daily-task-when">
                  <span className="small">{task.time}</span>
                  {appliesWhenScheduled(task.time) && <span className="small">Jika dijadwalkan</span>}
                  {task.retired && <span className="small">Arsip</span>}
                </div>
                <h3>{task.activity}</h3>
                <p><strong>Output:</strong> {task.output}</p>
                {task.entry?.note && <p className="daily-task-note"><strong>Catatan:</strong> {task.entry.note}</p>}
                {task.entry?.result_link && safeLink(task.entry.result_link) && <p className="daily-task-evidence">
                  <a href={task.entry.result_link} target="_blank" rel="noopener noreferrer">Buka link hasil</a>
                </p>}
                {!!task.entry?.result_files?.length && <div className="daily-task-evidence">
                  {task.entry.result_files.map(file => <button key={file.path} type="button" onClick={() => void download(file)}>{file.name}</button>)}
                </div>}
              </div>
              {data !== null && <div className="daily-task-actions">
                <span className={`badge ${statusClass[status]}`}>{dailyTaskStatusLabels[status]}</span>
                {canEdit && !task.retired && <button aria-label={`Update: ${task.activity}`}
                  onClick={() => {setSavedMessage('');setEditing({member, task});}}>Update</button>}
              </div>}
            </li>;
          })}
        </ul>
      </section>;
    })}
    {editing && !archived && <DailyTaskEditor {...editing} date={date} userId={profile.id} resultsReady={Boolean(data?.resultsReady)} onClose={() => setEditing(null)} onSaved={entry => {
      setData(previous => previous && {...previous, entries: [...previous.entries.filter(item => item.id !== entry.id), entry]});
      setEditing(null);
      setSavedMessage('Progres tugas tersimpan.');
    }}/>}
  </>;
}

export default function DailyTasks({members, profile}: {members: Member[]; profile: Profile}) {
  const [params, setParams] = useSearchParams();
  const [today, setToday] = useState(() => todayWib());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function syncDate() {
      clearTimeout(timer);
      const current = todayWib();
      setToday(current);
      const midnight = Date.parse(`${current}T00:00:00+07:00`) + 86400000;
      timer = setTimeout(syncDate, Math.max(100, midnight - Date.now()));
    }
    syncDate();
    window.addEventListener('focus', syncDate);
    return () => {clearTimeout(timer);window.removeEventListener('focus', syncDate);};
  }, []);
  const requestedDate = params.get('date');
  const date = requestedDate && validDate(requestedDate) && requestedDate <= today ? requestedDate : today;
  const manager = isManager(profile.role);
  const active = members.filter(member => member.is_active && (manager || member.user_id === profile.id));
  const pic = active.find(member => member.id === params.get('pic'));

  return <>
    <PageHead title="Daily Tasks" sub={manager
      ? 'Pantau progres harian tim dari checklist jobdesk setiap PIC.'
      : 'Catat progres dan hasil checklist jobdesk Anda.'}/>
    <div className="panel pad daily-task-filters">
      <label>Tanggal kerja (WIB)
        <input type="date" value={date} max={today} onChange={event => {
          const value = event.target.value;
          if (validDate(value) && value <= today) setParams(previous => {
            const next = new URLSearchParams(previous);
            if (value === today) next.delete('date');
            else next.set('date', value);
            return next;
          }, {replace: true});
        }}/>
      </label>
      {manager && <label>PIC
        <select value={pic?.id ?? ''} onChange={event => {
          const value = event.target.value;
          setParams(previous => {
            const next = new URLSearchParams(previous);
            if (value) next.set('pic', value);
            else next.delete('pic');
            return next;
          }, {replace: true});
        }}>
          <option value="">Semua PIC</option>
          {active.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
        </select>
      </label>}
    </div>
    {active.length > 0
      ? <DailyBoard key={`${date}:${today}`} date={date} today={today} members={pic ? [pic] : active} profile={profile}/>
      : <div className="panel"><Empty text="Profil PIC aktif belum terhubung ke akun ini."/></div>}
  </>;
}
