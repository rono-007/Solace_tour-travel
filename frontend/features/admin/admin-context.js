"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

const AdminBreadcrumbContext = createContext({
  breadcrumb: { section: "", item: "" },
  setBreadcrumb: () => {},
  checkRouteNavigation: () => true,
  registerUnsavedGuard: () => () => {},
});

export function AdminBreadcrumbProvider({ children }) {
  const [breadcrumb, setBreadcrumbState] = useState({ section: "", item: "" });
  const guardRef = useRef({ isDirty: false, onRequestNavigate: null });

  const setBreadcrumb = useCallback((section, item = "") => {
    setBreadcrumbState((prev) =>
      prev.section === section && prev.item === item
        ? prev
        : { section: section || "", item: item || "" },
    );
  }, []);

  const registerUnsavedGuard = useCallback((isDirty, onRequestNavigate) => {
    guardRef.current = { isDirty: Boolean(isDirty), onRequestNavigate };
    return () => {
      guardRef.current = { isDirty: false, onRequestNavigate: null };
    };
  }, []);

  const checkRouteNavigation = useCallback((href) => {
    if (!guardRef.current.isDirty) return true;
    if (typeof guardRef.current.onRequestNavigate === "function") {
      guardRef.current.onRequestNavigate(href);
      return false;
    }
    return window.confirm("Discard unsaved changes and leave this screen?");
  }, []);

  return (
    <AdminBreadcrumbContext.Provider
      value={{
        breadcrumb,
        setBreadcrumb,
        checkRouteNavigation,
        registerUnsavedGuard,
      }}
    >
      {children}
    </AdminBreadcrumbContext.Provider>
  );
}

export function useAdminBreadcrumb(section, item = "") {
  const { setBreadcrumb } = useContext(AdminBreadcrumbContext);
  useEffect(() => {
    setBreadcrumb(section, item);
  }, [section, item, setBreadcrumb]);
}

export function useAdminUnsavedGuard(isDirty, onRequestNavigate) {
  const { registerUnsavedGuard } = useContext(AdminBreadcrumbContext);
  useEffect(() => {
    return registerUnsavedGuard(isDirty, onRequestNavigate);
  }, [isDirty, onRequestNavigate, registerUnsavedGuard]);
}

export function useCheckRouteNavigation() {
  return useContext(AdminBreadcrumbContext).checkRouteNavigation;
}

export function useCurrentBreadcrumb() {
  return useContext(AdminBreadcrumbContext).breadcrumb;
}
