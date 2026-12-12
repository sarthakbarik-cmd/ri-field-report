import { clearGoogleDriveSession, createGoogleDriveConnection } from '../services/googleDrive';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { User as FirebaseUser, onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase';
import {
  loginWithGoogle,
  logoutUser,
  syncUserProfile,
  getUserProfile,
} from '../services/cloudSyncService';
import { clearUserLocalData, removeLegacySharedLocalData, saveRIProfile } from '../utils/storage';

// Old builds kept case data in device-wide browser storage and uploaded it into
// whichever account signed in. Remove those shared copies once per page load.
removeLegacySharedLocalData();
import { UserProfile } from '../types';

type DriveSession = {
  uid: string;
  account: string;
  connection: ReturnType<typeof createGoogleDriveConnection>;
};

interface AuthContextType {
  user: FirebaseUser | null;
  userProfile: UserProfile | null;
  loading: boolean;
  login: () => Promise<FirebaseUser | null>;
  logout: () => Promise<void>;
  updateProfile: (data: Partial<UserProfile>) => Promise<void>;
  isCloudSynced: boolean;
  driveSession?: DriveSession;
  connectDrive: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  userProfile: null,
  loading: true,
  login: async () => null,
  logout: async () => {},
  updateProfile: async () => {},
  isCloudSynced: false,
  connectDrive: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const [driveSession, setDriveSession] = useState<DriveSession>();

  function driveConnection(uid: string) {
    const connection = createGoogleDriveConnection(uid, () => {
      setDriveSession(previous => previous?.connection === connection ? undefined : previous);
    });
    return connection;
  }

  async function connectDrive() {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Sign in before connecting Google Drive.');
    const connection = driveConnection(uid);
    const account = await connection.connect();
    if (auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed.');
    setDriveSession({ uid, account, connection });
  }

  function applyCloudProfile(profile: UserProfile, uid: string) {
    saveRIProfile({
      riName: profile.name,
      riNameOdia: profile.riNameOdia,
      riCircleOdia: profile.riCircleOdia,
      tahasilOdia: profile.tahasilOdia,
      districtOdia: profile.districtOdia,
      jurisdiction: profile.jurisdiction,
      riCircle: profile.riCircle || '',
      tahasil: profile.tahasil,
      district: profile.district,
      designation: profile.designation,
      officeName: profile.officeName,
      letterNoPrefix: profile.letterNoPrefix,
      phone: profile.phone,
    }, uid);
    setUserProfile(profile);
  }

  useEffect(() => {
    let revision = 0;
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      const request = ++revision;
      setUser(currentUser);
      const uid = currentUser?.uid;
      const connection = uid ? driveConnection(uid) : undefined;
      const account = connection?.account;
      setDriveSession(previous => {
        if (previous?.uid === uid) return previous;
        return uid && connection && account ? { uid, account, connection } : undefined;
      });
      setUserProfile(null);
      setLoading(!!currentUser);
      if (!currentUser) return;
      try {
        const profile = (await getUserProfile(currentUser.uid)) ?? (await syncUserProfile(currentUser));
        if (request === revision) applyCloudProfile(profile, currentUser.uid);
      } catch (err) {
        console.error('Failed to load user profile from cloud:', err);
      } finally {
        if (request === revision) setLoading(false);
      }
    });
    return () => {
      revision++;
      unsubscribe();
    };
  }, []);

  const login = async () => {
    setLoading(true);
    try {
      return await loginWithGoogle();
    } catch (error) {
      setLoading(false);
      throw error;
    }
  };

  const logout = async () => {
    setLoading(true);
    try {
      const uid = auth.currentUser?.uid;
      await logoutUser();
      if (uid) {
        clearGoogleDriveSession(uid);
        clearUserLocalData(uid);
      }
      setDriveSession(undefined);
      setUser(null);
      setUserProfile(null);
    } finally {
      setLoading(false);
    }
  };

  const updateProfile = async (data: Partial<UserProfile>) => {
    if (!user || auth.currentUser?.uid !== user.uid) throw new Error('Sign in again before saving your profile.');
    const updated = await syncUserProfile(user, data);
    if (auth.currentUser?.uid !== user.uid) throw new Error('Your account changed while saving.');
    applyCloudProfile(updated, user.uid);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        userProfile,
        driveSession: driveSession?.uid === user?.uid ? driveSession : undefined,
        connectDrive,
        loading,
        login,
        logout,
        updateProfile,
        isCloudSynced: !!user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
