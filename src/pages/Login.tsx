import {useState} from 'react';
import type {FormEvent} from 'react';
import {ArrowRight,Eye,EyeOff,LockKeyhole} from 'lucide-react';
import {supabase,supabaseConfigError} from '../services/supabase';
import {asset} from '../components/ui';
import PasswordRecovery from './PasswordRecovery';

export default function Login(){
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [show,setShow]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [recover,setRecover]=useState(false);
  const [notice,setNotice]=useState('');

  async function submit(e:FormEvent){
    e.preventDefault();
    if(!supabase||busy)return;
    setBusy(true);
    setError('');
    setNotice('');
    try{
      const {error}=await supabase.auth.signInWithPassword({email:email.trim(),password});
      if(error)setError('Login gagal. Periksa email, password dan status akun.');
    }catch{
      setError('Koneksi gagal. Coba kembali.');
    }finally{
      setBusy(false);
      setPassword('');
    }
  }

  return <main className="signin">
    <section className="signin-visual" aria-label="JourneyFX Workspace">
      <div className="signin-brand">
        <img className="mark" src={asset('logo-journeyfx')} alt=""/>
        <span>JourneyFX</span>
      </div>
      <div className="signin-caption">
        <p>Ruang kerja tim</p>
        <h2>Kerja tim,<br/>lebih terarah.</h2>
      </div>
    </section>
    <section className="signin-form" aria-label="Masuk ke workspace">
      <div className="signin-content">
        <div className="signin-wordmark">
          <img className="mark" src={asset('logo-journeyfx')} alt=""/>
          <strong>JourneyFX Workspace</strong>
        </div>
        {recover ? <PasswordRecovery initialEmail={email} onBack={(address,info)=>{
          setEmail(address);
          setPassword('');
          setError('');
          setNotice(info??'');
          setRecover(false);
        }}/> : <>
          <div className="signin-heading">
            <h1>Selamat datang.</h1>
            <p>Masuk dengan akun internal untuk membuka workspace Anda.</p>
          </div>
          {notice&&<p role="status" className="signin-notice">{notice}</p>}
          <form onSubmit={submit}>
            <label>Email<input type="email" autoComplete="username" placeholder="nama@perusahaan.com" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
            <div className="signin-password">
              <label htmlFor="signin-password">Password</label>
              <div className="signin-password-input">
                <input id="signin-password" required type={show?'text':'password'} autoComplete="current-password" placeholder="Masukkan password" value={password} onChange={e=>setPassword(e.target.value)}/>
                <button type="button" className="ghost" aria-label={show?'Sembunyikan password':'Tampilkan password'} onClick={()=>setShow(v=>!v)}>{show?<EyeOff size={18}/>:<Eye size={18}/>}</button>
              </div>
            </div>
            {(error||supabaseConfigError)&&<p role="alert" className="errorbox">{error||supabaseConfigError}</p>}
            <button className="primary signin-submit" disabled={busy||!supabase} type="submit">{busy?'Signing in…':'Sign in'}<ArrowRight size={17}/></button>
          </form>
          <button type="button" className="ghost signin-recover" disabled={busy||!supabase} onClick={()=>{
            setPassword('');
            setError('');
            setNotice('');
            setRecover(true);
          }}>Lupa password?</button>
        </>}
        <p className="signin-policy"><LockKeyhole size={14}/> Khusus anggota tim JourneyFX</p>
      </div>
    </section>
  </main>;
}
