import { configureStore, createListenerMiddleware, isAnyOf } from "@reduxjs/toolkit";
import authReducer, { logout, setCredentials } from "../features/auth/authSlice";
import toastReducer from "../features/toasts/toastSlice";
import { baseApi } from "../services/baseApi";

// Clear cached, user-specific API data whenever the signed-in account
// changes so one session never shows another session's records.
const authListener = createListenerMiddleware();
authListener.startListening({
  matcher: isAnyOf(setCredentials, logout),
  effect: (_action, listenerApi) => {
    listenerApi.dispatch(baseApi.util.resetApiState());
  },
});

export const store = configureStore({
  reducer: {
    auth: authReducer,
    toasts: toastReducer,
    [baseApi.reducerPath]: baseApi.reducer,
  },
  middleware: (getDefault) => getDefault().concat(baseApi.middleware, authListener.middleware),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
