import { configureStore } from "@reduxjs/toolkit";
import authReducer from "../features/auth/authSlice";
import toastReducer from "../features/toasts/toastSlice";
import { baseApi } from "../services/baseApi";

export const store = configureStore({
  reducer: {
    auth: authReducer,
    toasts: toastReducer,
    [baseApi.reducerPath]: baseApi.reducer,
  },
  middleware: (getDefault) => getDefault().concat(baseApi.middleware),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
