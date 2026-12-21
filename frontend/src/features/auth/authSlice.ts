import { createSlice } from "@reduxjs/toolkit";
import type { PayloadAction } from "@reduxjs/toolkit";
import type { AuthState, AuthUser } from "../../types/auth";
import { clearAuth } from "../../lib/storage";

clearAuth();

const initialState: AuthState = {
  token: null,
  user: null,
  initialized: false,
};

const slice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    setCredentials: (state, action: PayloadAction<{ token: string; user: AuthUser }>) => {
      state.token = action.payload.token;
      state.user = action.payload.user;
      state.initialized = true;
    },
    logout: (state) => {
      state.token = null;
      state.user = null;
      state.initialized = true;
      clearAuth();
    },
    setInitialized: (state) => {
      state.initialized = true;
    },
  },
});

export const { setCredentials, logout, setInitialized } = slice.actions;
export default slice.reducer;
