import { odiaProfileLabels } from '../utils/profileOdia';
import { ProfileSignatures } from './ProfileSignatures';
import { RIJurisdictionPicker, type RIJurisdictionSelection } from './RIJurisdictionPicker';
import React, { useState } from 'react';
import { Shield, Save, X, User, MapPin, FileText, CheckCircle2, Building, Phone, Briefcase, Hash } from 'lucide-react';
import { RIProfile } from '../types';
import { getRIProfile, saveRIProfile } from '../utils/storage';
import { deriveCircleTag } from '../utils/dispatchNumberService';
import { useAuth } from '../lib/AuthContext';

interface RIProfileModalProps {
  isOpen: boolean;
  language: 'en' | 'or';
  onClose: () => void;
  currentProfile: RIProfile;
  onProfileUpdated: (updated: RIProfile) => void;
}

export const RIProfileModal: React.FC<RIProfileModalProps> = ({
  isOpen,
  language,
  onClose,
  currentProfile,
  onProfileUpdated,
}) => {
  const { user, updateProfile, driveSession, connectDrive } = useAuth();
  const [connectingDrive, setConnectingDrive] = useState(false);
  const [driveError, setDriveError] = useState('');
  const t = (en: string, or: string) => language === 'or' ? or : en;

  async function authorizeDrive() {
    setConnectingDrive(true);
    setDriveError('');
    try {
      await connectDrive();
    } catch (error) {
      setDriveError(error instanceof Error ? error.message : String(error));
    } finally {
      setConnectingDrive(false);
    }
  }

  const [odiaLabels, setOdiaLabels] = useState({
    riNameOdia: currentProfile.riNameOdia ?? '',
    riCircleOdia: currentProfile.riCircleOdia ?? '',
    tahasilOdia: currentProfile.tahasilOdia ?? '',
    districtOdia: currentProfile.districtOdia ?? '',
  });
  const [riName, setRiName] = useState(currentProfile.riName || '');
  const [designation, setDesignation] = useState(currentProfile.designation || 'Revenue Inspector (ରାଜସ୍ୱ ନିରୀକ୍ଷକ)');
  const [riCircle, setRiCircle] = useState(currentProfile.riCircle || '');
  const [tahasil, setTahasil] = useState(currentProfile.tahasil || 'Champua');
  const [district, setDistrict] = useState(currentProfile.district || 'Kendujhar');
  const [officeName, setOfficeName] = useState(currentProfile.officeName || '');
  const [letterNoPrefix, setLetterNoPrefix] = useState(currentProfile.letterNoPrefix || '');
  const [phone, setPhone] = useState(currentProfile.phone || '');
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [selection, setSelection] = useState<RIJurisdictionSelection>();
  const browserProfile = user && !currentProfile.riCircle ? getRIProfile(null) : null;

  const fillFromBrowser = () => {
    if (!browserProfile) return;
    setRiName(browserProfile.riName);
    setOdiaLabels({
      riNameOdia: browserProfile.riNameOdia ?? '',
      riCircleOdia: browserProfile.riCircleOdia ?? '',
      tahasilOdia: browserProfile.tahasilOdia ?? '',
      districtOdia: browserProfile.districtOdia ?? '',
    });
    setRiCircle(browserProfile.riCircle);
    setDesignation(browserProfile.designation || 'Revenue Inspector');
    setTahasil(browserProfile.tahasil || '');
    setDistrict(browserProfile.district || '');
    setOfficeName(browserProfile.officeName || '');
    setLetterNoPrefix(browserProfile.letterNoPrefix || '');
    setPhone(browserProfile.phone || '');
  };

  if (!isOpen) return null;

  const handleCircleOrTahasilChange = (newCircle: string, newTahasil: string) => {
    setRiCircle(newCircle);
    setTahasil(newTahasil);
    if (!officeName || officeName.startsWith('Office of the Revenue Inspector')) {
      const circlePart = newCircle ? ` ${newCircle}` : '';
      const tahasilPart = newTahasil ? `, Tahasil: ${newTahasil}` : '';
      setOfficeName(`Office of the Revenue Inspector${circlePart}${tahasilPart}`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (user && !selection) { setSaveError('Select and verify your district, tahasil and RI circle.'); return; }
    setSaving(true);
    setSaveError('');
    const updated: RIProfile = {
      riName: riName.trim(),
      riNameOdia: odiaLabels.riNameOdia.trim(),
      riCircleOdia: odiaLabels.riCircleOdia.trim(),
      tahasilOdia: odiaLabels.tahasilOdia.trim(),
      districtOdia: odiaLabels.districtOdia.trim(),
      designation: designation.trim(),
      jurisdiction: selection?.jurisdiction,
      riCircle: selection?.circle ?? riCircle.trim(),
      tahasil: selection?.tahasil ?? (tahasil.trim() || 'Champua'),
      district: selection?.district ?? (district.trim() || 'Kendujhar'),
      officeName: officeName.trim() || ((selection?.circle || riCircle) ? `Office of the Revenue Inspector, ${selection?.circle || riCircle}` : ''),
      letterNoPrefix: letterNoPrefix.trim(),
      phone: phone.trim(),
    };

    try {
      if (user) {
        await updateProfile({
          name: updated.riName,
          riNameOdia: updated.riNameOdia,
          riCircleOdia: updated.riCircleOdia,
          tahasilOdia: updated.tahasilOdia,
          districtOdia: updated.districtOdia,
          jurisdiction: updated.jurisdiction,
          riCircle: updated.riCircle,
          tahasil: updated.tahasil,
          district: updated.district,
          designation: updated.designation,
          officeName: updated.officeName,
          letterNoPrefix: updated.letterNoPrefix,
          phone: updated.phone,
        });
      } else {
        saveRIProfile(updated, null);
      }
    } catch {
      setSaveError('Could not save your profile to Firebase. Check your connection and try again.');
      setSaving(false);
      return;
    }

    onProfileUpdated(updated);
    setSaving(false);

    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
      onClose();
    }, 1200);
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center space-x-2.5">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-lg shadow-md">
              <Shield className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-900">
                Official Revenue Officer Profile
              </h3>
              <p className="text-xs text-slate-500">
                Configure your Name, Tahasil, RI Circle & District for auto-populating reports
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {savedSuccess ? (
          <div className="p-6 bg-emerald-50 border border-emerald-200 rounded-xl text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto animate-bounce" />
            <h4 className="font-bold text-emerald-900 text-sm">{user ? 'Profile saved to your Google account' : 'Profile saved on this device'}</h4>
            <p className="text-xs text-emerald-700">
              All modules (Khana-2, Farmer Land Share, Legal Heir, Disaster Relief) will now auto-fetch these details.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {browserProfile?.riCircle && (
              <button type="button" disabled={saving} onClick={fillFromBrowser} className="rounded-lg border border-blue-300 px-3 py-2 text-sm text-blue-800">
                Use previously saved details from this browser
              </button>
            )}
            {saveError && <p role="alert" className="text-sm text-red-700">{saveError}</p>}
            {/* Officer Name & Designation */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-blue-600" />
                  <span>Officer Name (ଅଧିକାରୀଙ୍କ ନାମ) *</span>
                </label>
                <input
                  type="text"
                  required
                  value={riName}
                  onChange={(e) => setRiName(e.target.value)}
                  placeholder="e.g. Shri Sarthak Sarathi Barik"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Designation (ପଦବୀ)</span>
                </label>
                <input
                  type="text"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="e.g. Revenue Inspector / ରାଜସ୍ୱ ନିରୀକ୍ଷକ"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                />
              </div>
            </div>

            <fieldset className="grid gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-2">
              <legend className="px-1 text-xs font-semibold">ଓଡ଼ିଆ ନାମ / Odia spellings</legend>
              <p className="text-xs text-slate-600 sm:col-span-2">These spellings appear on the Odia dashboard and dispatch letterhead.</p>
              {([
                ['riNameOdia', 'ଅଧିକାରୀଙ୍କ ନାମ', ''],
                ['riCircleOdia', 'ରାଜସ୍ୱ ମଣ୍ଡଳ', odiaProfileLabels({ riName, riCircle: selection?.circle ?? riCircle }).circle],
                ['tahasilOdia', 'ତହସିଲ', odiaProfileLabels({ riName, riCircle, tahasil: selection?.tahasil ?? tahasil }).tahasil],
                ['districtOdia', 'ଜିଲ୍ଲା', odiaProfileLabels({ riName, riCircle, district: selection?.district ?? district }).district],
              ] as const).map(([key, label, hint]) => (
                <label key={key} className="grid gap-1 text-xs font-semibold">{label}
                  <input lang="or" className="rounded-lg border border-slate-300 p-2" value={odiaLabels[key]}
                    placeholder={hint} onChange={event => setOdiaLabels(previous => ({ ...previous, [key]: event.target.value }))} />
                </label>
              ))}
            </fieldset>

            {user && <RIJurisdictionPicker initial={currentProfile.jurisdiction} onSelect={setSelection} />}
            {!user && <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                  <span>RI Circle / ସର୍କଲ *</span>
                </label>
                <input
                  type="text"
                  required
                  value={riCircle}
                  onChange={(e) => handleCircleOrTahasilChange(e.target.value, tahasil)}
                  placeholder="e.g. Chimila Circle / ଚିମିଳା"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Building className="w-3.5 h-3.5 text-purple-600" />
                  <span>Tahasil (ତହସିଲ) *</span>
                </label>
                <input
                  type="text"
                  required
                  value={tahasil}
                  onChange={(e) => handleCircleOrTahasilChange(riCircle, e.target.value)}
                  placeholder="e.g. Champua / ଚମ୍ପୁଆ"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                />
              </div>
            </div>

            }
            {/* District & Office Ref Letter Prefix */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {!user && <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-amber-600" />
                  <span>District (ଜିଲ୍ଲା) *</span>
                </label>
                <input
                  type="text"
                  required
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  placeholder="e.g. Keonjhar / କେନ୍ଦୁଝର"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                />
              </div>}

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-blue-600" />
                  <span>Circle Tag / Letter Prefix</span>
                </label>
                <input
                  type="text"
                  value={letterNoPrefix}
                  onChange={(e) => setLetterNoPrefix(e.target.value)}
                  placeholder="e.g. CHI (Defaults to Circle Code)"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white uppercase"
                />
              </div>
            </div>

            {/* Automated Dispatch Numbering Preview Badge */}
            {(() => {
              const circleCode = deriveCircleTag(selection?.circle ?? riCircle, letterNoPrefix);
              return (
                <div className="p-3 bg-slate-900 text-white rounded-xl text-xs space-y-2 shadow-inner border border-slate-800">
                  <div className="flex items-center justify-between border-b border-slate-700 pb-1.5">
                    <span className="font-bold text-[11px] text-amber-300 flex items-center gap-1.5">
                      <Hash className="w-3.5 h-3.5" /> Automated Dispatch Numbering Active
                    </span>
                    <span className="px-2 py-0.5 rounded bg-blue-600 text-white font-mono font-bold text-[10px]">
                      TAG: {circleCode}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11px] font-mono">
                    <div className="bg-slate-800/80 p-2 rounded border border-slate-700">
                      <div className="text-[9px] text-slate-400 font-sans uppercase font-bold">Khana-2</div>
                      <div className="text-emerald-400 font-bold">{circleCode}/COL/01</div>
                    </div>
                    <div className="bg-slate-800/80 p-2 rounded border border-slate-700">
                      <div className="text-[9px] text-slate-400 font-sans uppercase font-bold">PPAS Farmer</div>
                      <div className="text-blue-400 font-bold">{circleCode}/FR/01</div>
                    </div>
                    <div className="bg-slate-800/80 p-2 rounded border border-slate-700">
                      <div className="text-[9px] text-slate-400 font-sans uppercase font-bold">Legal Heirs</div>
                      <div className="text-purple-400 font-bold">{circleCode}/LHC/01</div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Full Office Header & Phone */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Building className="w-3.5 h-3.5 text-slate-600" />
                  <span>Official Office Header (କାର୍ଯ୍ୟାଳୟ)</span>
                </label>
                <input
                  type="text"
                  value={officeName}
                  onChange={(e) => setOfficeName(e.target.value)}
                  placeholder="e.g. Office of the Revenue Inspector, Chimila"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Official Contact / Mobile (ଫୋନ୍)</span>
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g. 9861000000"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                />
              </div>
            </div>

            <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-[11px] text-blue-900 leading-relaxed">
              💡 <strong>Auto-Link Feature</strong>: Once configured, your Name, RI Circle, Tahasil, and District will be automatically fetched when creating new Khana-2 cases, Farmer PPAS land share inquiries, OLR 19(1)(c) reports, and Disaster Relief assessments.
            </div>

            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow-md transition flex items-center space-x-1.5"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Saving…' : 'Save & Apply to System'}</span>
              </button>
            </div>
            {user && <section className="space-y-2 rounded-xl border border-slate-200 p-4">
              <h3 className="font-semibold">Google Drive</h3>
              <p className="text-sm">{driveSession
                ? t('Connected for all workspaces', 'ସମସ୍ତ କାର୍ଯ୍ୟକ୍ଷେତ୍ର ପାଇଁ ସଂଯୁକ୍ତ') + ' · ' + driveSession.account
                : t('Connect once to file incoming letters and issued PDFs across the site.', 'ସମସ୍ତ କାର୍ଯ୍ୟକ୍ଷେତ୍ରରେ ପ୍ରାପ୍ତ ପତ୍ର ଓ ଜାରି PDF ସଂରକ୍ଷଣ ପାଇଁ ଥରେ ଯୋଡ଼ନ୍ତୁ।')}</p>
              <button type="button" disabled={connectingDrive} onClick={() => void authorizeDrive()}
                className="rounded-lg bg-emerald-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
                {connectingDrive ? t('Connecting…', 'ସଂଯୋଗ ହେଉଛି…')
                  : driveSession ? t('Reconnect Google Drive', 'Google Drive ପୁଣି ଯୋଡ଼ନ୍ତୁ')
                    : t('Connect Google Drive', 'Google Drive ଯୋଡ଼ନ୍ତୁ')}
              </button>
              {driveError && <p role="alert" className="text-sm text-rose-800">{driveError}</p>}
            </section>}
            {user && <ProfileSignatures uid={user.uid} />}
          </form>
        )}
      </div>
    </div>
  );
};
