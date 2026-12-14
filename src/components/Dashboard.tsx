import { odiaProfileLabels } from '../utils/profileOdia';
import React, { useState, useEffect } from 'react';
import { WorkspaceSection } from './WorkspaceSection';
import {
  CalendarDays,
  FileText,
  Clock,
  CheckCircle2,
  AlertCircle,
  Building2,
  Users,
  MapPin,
  Cloud,
  RefreshCw,
  Edit3,
  LayoutGrid,
} from 'lucide-react';
import {
  CaseData,
  ModuleType,
  RIProfile,
  FarmerVerificationCase,
  LegalHeirEnquiryCase,
  DisasterDamageRecord,
  Column2CampRecord,
} from '../types';
import { useAuth } from '../lib/AuthContext';
import {
  saveCloudCase,
  saveCloudFarmerCase,
  saveCloudLegalHeirCase,
  saveCloudDisasterRecord,
  saveCloudColumn2CampRecord,
  fetchCloudFarmerCases,
  fetchCloudLegalHeirCases,
  fetchCloudDisasterRecords,
  fetchCloudColumn2CampRecords,
} from '../services/cloudSyncService';
import {
  getAllFarmerCases,
  setFarmerCasesFromCloud,
  getAllLegalHeirCases,
  setLegalHeirCasesFromCloud,
  getAllColumn2CampRecords,
  setColumn2CampRecordsFromCloud,
} from '../utils/storage';

interface DashboardProps {
  cases: CaseData[];
  riProfile: RIProfile;
  onNewCase: () => void;
  onOpenCase: (id: string, step?: number) => void;
  onViewReport: (id: string) => void;
  onDeleteCase: (id: string) => void;
  onSelectModule: (module: ModuleType) => void;
  onOpenRIProfile?: () => void;
  onOpenVault: () => void;
  language: 'en' | 'or';
}

export const Dashboard: React.FC<DashboardProps> = ({
  cases,
  riProfile,
  onNewCase,
  onOpenCase,
  onViewReport,
  onDeleteCase,
  onSelectModule,
  onOpenRIProfile,
  onOpenVault,
  language,
}) => {
  const odia = language === 'or';
  const profileLabels = odia ? odiaProfileLabels(riProfile) : {
    name: riProfile.riName, circle: riProfile.riCircle, tahasil: riProfile.tahasil, district: riProfile.district,
  };
  const { user, isCloudSynced } = useAuth();
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [syncSuccessMsg, setSyncSuccessMsg] = useState<string | null>(null);

  // Live counts and data for active modules
  const [farmerCases, setFarmerCases] = useState<FarmerVerificationCase[]>([]);
  const [legalHeirCases, setLegalHeirCases] = useState<LegalHeirEnquiryCase[]>([]);
  const [disasterRecords, setDisasterRecords] = useState<DisasterDamageRecord[]>([]);
  const [column2CampRecords, setColumn2CampRecords] = useState<Column2CampRecord[]>([]);

  // Load counts on mount & user change
  useEffect(() => {
    // 1. Local data
    const localFarmer = getAllFarmerCases();
    setFarmerCases(localFarmer);
    const localLegalHeir = getAllLegalHeirCases();
    setLegalHeirCases(localLegalHeir);
    setDisasterRecords([]);
    const localCamp = getAllColumn2CampRecords();
    setColumn2CampRecords(localCamp);

    // 2. Cloud sync updates if authenticated
    if (user) {
      fetchCloudFarmerCases(user.uid)
        .then((fc) => {
          setFarmerCases(fc);
          setFarmerCasesFromCloud(fc);
        })
        .catch(() => {});

      fetchCloudLegalHeirCases(user.uid)
        .then((lhc) => {
          setLegalHeirCases(lhc);
          setLegalHeirCasesFromCloud(lhc);
        })
        .catch(() => {});

      fetchCloudDisasterRecords(user.uid)
        .then((drs) => setDisasterRecords(drs))
        .catch(() => {});

      fetchCloudColumn2CampRecords(user.uid)
        .then((ccr) => {
          setColumn2CampRecords(ccr);
          setColumn2CampRecordsFromCloud(ccr);
        })
        .catch(() => {});
    }
  }, [user]);

  const totalAllCases =
    cases.length +
    column2CampRecords.length +
    farmerCases.length +
    legalHeirCases.length +
    disasterRecords.length;

  // Manual Sync All button to guarantee all local items sync to Cloud Firestore
  const handleForceSyncAll = async () => {
    if (!user) return;
    setIsSyncingAll(true);
    try {
      for (const c of cases) {
        await saveCloudCase(user.uid, c);
      }
      for (const camp of column2CampRecords) {
        await saveCloudColumn2CampRecord(user.uid, camp);
      }
      for (const fc of farmerCases) {
        await saveCloudFarmerCase(user.uid, fc);
      }
      for (const lhc of legalHeirCases) {
        await saveCloudLegalHeirCase(user.uid, lhc);
      }
      for (const dr of disasterRecords) {
        await saveCloudDisasterRecord(user.uid, dr);
      }
      setSyncSuccessMsg(`Successfully synced all 5 modules (${totalAllCases} records) to Cloud Firestore!`);
      setTimeout(() => setSyncSuccessMsg(null), 4000);
    } catch (err) {
      console.error('Error in force sync:', err);
      alert('Cloud Sync error: ' + (err as Error).message);
    } finally {
      setIsSyncingAll(false);
    }
  };

  return (
    <div className="jade-dashboard min-h-screen text-slate-800 p-4 sm:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-7">
        
        {/* ==================== 1. PERSONALIZED WELCOME HERO BANNER ==================== */}
        <div className="jade-glass jade-hero rounded-2xl p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative overflow-hidden">
          {/* Subtle decorative background graphic */}
          <div className="absolute right-0 top-0 translate-x-12 -translate-y-12 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

          <div className="space-y-2.5 z-10 max-w-3xl">
            {/* RI Circle & Sync status badge */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-600/40 text-blue-200 border border-blue-400/30 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-blue-300" />
                <span>
                  {profileLabels.circle ? `${odia ? 'ରାଜସ୍ୱ ମଣ୍ଡଳ' : 'RI Circle'} · ${profileLabels.circle}` : (odia ? 'ରାଜସ୍ୱ ନିରୀକ୍ଷକଙ୍କ କାର୍ଯ୍ୟ ବିଭାଗ' : 'Revenue Inspector Workspace')}
                </span>
              </span>

              {riProfile.tahasil && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-700/60 text-slate-300 border border-slate-600">
                  {odia ? 'ତହସିଲ' : 'Tahasil'} · {profileLabels.tahasil}
                </span>
              )}

              {riProfile.district && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-700/60 text-slate-300 border border-slate-600">
                  {odia ? 'ଜିଲ୍ଲା' : 'District'} · {profileLabels.district}
                </span>
              )}

              {isCloudSynced && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-950/80 text-emerald-300 border border-emerald-500/40">
                  <Cloud className="w-3 h-3 text-emerald-400" />
                  {odia ? 'କ୍ଲାଉଡ୍ ସହ ସମନ୍ୱିତ' : 'Cloud synced'}
                </span>
              )}
            </div>

            {/* Personalized greeting */}
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white flex flex-wrap items-baseline gap-2">
              <span>{odia ? 'ସ୍ୱାଗତ' : 'Welcome'}, {profileLabels.name || (odia ? 'ରାଜସ୍ୱ ନିରୀକ୍ଷକ' : 'Revenue Inspector')}</span>
              <span className="text-blue-400 font-normal text-lg sm:text-xl">
                {riProfile.designation ? `(${odia ? 'ରାଜସ୍ୱ ନିରୀକ୍ଷକ' : riProfile.designation})` : ''}
              </span>
            </h1>

            {syncSuccessMsg && (
              <p className="text-xs font-bold text-emerald-300 bg-emerald-950/90 px-3 py-1.5 rounded-lg border border-emerald-500/40 inline-flex items-center gap-1.5 mt-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {syncSuccessMsg}
              </p>
            )}
          </div>

          {/* Header Quick Actions */}
          <div className="flex flex-wrap items-center gap-2.5 z-10 lg:max-w-sm lg:justify-end">
            <div className="flex items-center gap-2 rounded-xl border border-green-900/10 bg-white/60 px-3 py-2 text-sm font-semibold">
              <CalendarDays aria-hidden="true" className="h-4 w-4" />
              {new Intl.DateTimeFormat(odia ? 'or-IN' : 'en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(new Date())}
            </div>
            {onOpenRIProfile && (
              <button
                type="button"
                onClick={onOpenRIProfile}
                className="inline-flex items-center justify-center space-x-1.5 px-3.5 py-2 rounded-xl border border-slate-600 bg-slate-800/80 hover:bg-slate-700 text-slate-200 font-semibold text-xs transition shadow-sm"
                title="Update your RI Name, Circle, Tahasil, and Office details"
              >
                <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                <span>{odia ? 'ଅଧିକାରୀଙ୍କ ପ୍ରୋଫାଇଲ୍' : 'RI Profile Details'}</span>
              </button>
            )}

            {user && (
              <button
                type="button"
                onClick={handleForceSyncAll}
                disabled={isSyncingAll}
                className="inline-flex items-center justify-center space-x-1.5 px-3.5 py-2 rounded-xl border border-emerald-500/50 bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-200 font-semibold text-xs transition shadow-sm disabled:opacity-50"
                title="Synchronize all cases across devices"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${isSyncingAll ? 'animate-spin' : ''}`} />
                <span>{isSyncingAll ? (odia ? 'ସମନ୍ୱୟ ଚାଲିଛି…' : 'Syncing…') : (odia ? 'କ୍ଲାଉଡ୍ ସମନ୍ୱୟ' : 'Sync Cloud')}</span>
              </button>
            )}
          </div>
        </div>

        <WorkspaceSection language={language} signedIn={!!user} onNewCase={onNewCase} onOpenVault={onOpenVault} onSelectModule={onSelectModule} />

      </div>
    </div>
  );
};
