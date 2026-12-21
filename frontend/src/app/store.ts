import { configureStore, createListenerMiddleware, isAnyOf } from "@reduxjs/toolkit";
import authReducer, { logout, setCredentials } from "../features/auth/authSlice";
import toastReducer from "../features/toasts/toastSlice";
import { baseApi } from "../services/baseApi";

// Clear cached, user-specific API data whenever the signed-in account
// changes or logs out so one session never shows another session's records.
// Token rotation for the same user keeps existing cached data intact.
const authListener = createListenerMiddleware();
authListener.startListening({
  matcher: isAnyOf(setCredentials, logout),
  effect: (action, listenerApi) => {
    if (setCredentials.match(action)) {
      const previousUserId =
        (listenerApi.getOriginalState() as RootState).auth.user?.userId ?? null;
      if (previousUserId === action.payload.user.userId) return;
    }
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
