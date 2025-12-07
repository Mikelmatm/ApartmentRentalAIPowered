// src/providers/AuthProvider.jsx
import { createContext, useContext, useEffect, useState } from "react";
import supabase from "../lib/supabase";

const AuthContext = createContext({});

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    loadUser();

    const { data: authListener } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
          if (session?.user) {
            await loadUserProfile(session.user);
          }
        } else if (event === "SIGNED_OUT") {
          setUser(null);
          setProfile(null);
        }
      }
    );

    return () => {
      authListener?.subscription?.unsubscribe();
    };
  }, []);

  const loadUser = async () => {
    try {
      setLoading(true);
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError) throw sessionError;

      if (session?.user) {
        await loadUserProfile(session.user);
      }
    } catch (err) {
      console.error("Load user error:", err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadUserProfile = async (authUser) => {
    try {
      const { data: profileData, error: profileError } = await supabase
        .from("users")
        .select("*")
        .eq("id", authUser.id)
        .single();

      if (profileError) {
        console.error("Profile error details:", profileError);
        throw profileError;
      }

      setUser(authUser);
      setProfile(profileData);
    } catch (err) {
      console.error("Load profile error:", err);
      setError(err.message);
    }
  };

  const signUp = async (email, password, userData = {}) => {
    try {
      setLoading(true);
      setError(null);

      // Sign up with metadata - the trigger will create the profile automatically
      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            role: userData.role || "tenant",
            full_name: userData.full_name || "",
            phone: userData.phone || "",
          },
        },
      });

      if (signUpError) throw signUpError;

      if (data.user) {
        console.log("User created:", data.user.id);

        // Wait for trigger to create profile (give it a moment)
        await new Promise((resolve) => setTimeout(resolve, 1500));

        // Now load the profile
        await loadUserProfile(data.user);
      }

      return { success: true, data };
    } catch (err) {
      console.error("Sign up error:", err);
      setError(err.message);
      return { success: false, error: err.message };
    } finally {
      setLoading(false);
    }
  };

  const signIn = async (email, password) => {
    try {
      setLoading(true);
      setError(null);

      const { data, error: signInError } =
        await supabase.auth.signInWithPassword({
          email,
          password,
        });

      if (signInError) throw signInError;

      if (data.user) {
        await loadUserProfile(data.user);
      }

      return { success: true, data };
    } catch (err) {
      console.error("Sign in error:", err);
      setError(err.message);
      return { success: false, error: err.message };
    } finally {
      setLoading(false);
    }
  };

  const signOut = async () => {
    try {
      setLoading(true);
      setError(null);

      const { error: signOutError } = await supabase.auth.signOut();

      if (signOutError) throw signOutError;

      setUser(null);
      setProfile(null);

      return { success: true };
    } catch (err) {
      console.error("Sign out error:", err);
      setError(err.message);
      return { success: false, error: err.message };
    } finally {
      setLoading(false);
    }
  };

  const updateProfile = async (updates) => {
    try {
      setLoading(true);
      setError(null);

      if (!user) {
        throw new Error("No user logged in");
      }

      const { data, error: updateError } = await supabase
        .from("users")
        .update(updates)
        .eq("id", user.id)
        .select()
        .single();

      if (updateError) throw updateError;

      setProfile(data);

      return { success: true, data };
    } catch (err) {
      console.error("Update profile error:", err);
      setError(err.message);
      return { success: false, error: err.message };
    } finally {
      setLoading(false);
    }
  };

  const hasRole = (role) => {
    return profile?.role === role;
  };

  const hasAnyRole = (roles) => {
    return roles.includes(profile?.role);
  };

  const isAdmin = () => {
    return profile?.role === "admin";
  };

  const isLandlord = () => {
    return profile?.role === "landlord";
  };

  const isTenant = () => {
    return profile?.role === "tenant";
  };

  const isAuthenticated = () => {
    return !!user && !!profile;
  };

  const value = {
    user,
    profile,
    loading,
    error,
    signUp,
    signIn,
    signOut,
    updateProfile,
    hasRole,
    hasAnyRole,
    isAdmin,
    isLandlord,
    isTenant,
    isAuthenticated,
    role: profile?.role,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const ProtectedRoute = ({ children, allowedRoles = [] }) => {
  const { loading, isAuthenticated, hasAnyRole } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-[#006239] border-t-transparent rounded-full animate-spin mx-auto"></div>
          <p className="mt-4 text-gray-400">Loading...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated()) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-white mb-4">Access Denied</h2>
          <p className="text-gray-400 mb-6">
            You need to be logged in to view this page.
          </p>
          <a
            href="/"
            className="px-6 py-3 bg-[#006239] text-white rounded-lg hover:bg-[#00804d]"
          >
            Go to Home
          </a>
        </div>
      </div>
    );
  }

  if (allowedRoles.length > 0 && !hasAnyRole(allowedRoles)) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-white mb-4">Unauthorized</h2>
          <p className="text-gray-400 mb-6">
            You don't have permission to access this page.
          </p>
          <a
            href="/"
            className="px-6 py-3 bg-[#006239] text-white rounded-lg hover:bg-[#00804d]"
          >
            Go to Home
          </a>
        </div>
      </div>
    );
  }

  return children;
};
