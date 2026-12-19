'use client';

import React, { createContext, useContext } from 'react';

interface ProfileModalContextValue {
  openProfileModal: () => void;
}

const ProfileModalContext = createContext<ProfileModalContextValue>({
  openProfileModal: () => {},
});

export function ProfileModalProvider({
  openProfileModal,
  children,
}: {
  openProfileModal: () => void;
  children: React.ReactNode;
}) {
  return (
    <ProfileModalContext.Provider value={{ openProfileModal }}>
      {children}
    </ProfileModalContext.Provider>
  );
}

export function useProfileModal() {
  return useContext(ProfileModalContext);
}
