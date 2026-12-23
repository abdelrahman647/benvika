import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { isSupabaseConfigured, supabase } from "../lib/supabase";

export default function SignInScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      if (!supabase) {
        if (active) setChecking(false);
        return;
      }
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session) {
          if (active) setChecking(false);
          return;
        }
        const { data, error } = await supabase.rpc("is_wekala_staff");
        if (!active) return;
        if (error) {
          setErrorMessage(`Could not verify staff access: ${error.message}`);
          setChecking(false);
          return;
        }
        if (data === true) {
          router.replace("/(staff)/intake");
        } else {
          await supabase.auth.signOut({ scope: "local" });
          setErrorMessage("Not an approved staff account");
          setChecking(false);
        }
      } catch (err) {
        if (active) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to check session.");
          setChecking(false);
        }
      }
    }
    void restoreSession();
    return () => {
      active = false;
    };
  }, [router]);

  async function handleSignIn() {
    if (!supabase) {
      setErrorMessage("Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY.");
      return;
    }
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setErrorMessage("Enter both email and password.");
      return;
    }

    setBusy(true);
    setErrorMessage("");
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (error) {
        setErrorMessage(error.message);
        return;
      }
      if (!data.session) {
        setErrorMessage("Sign-in did not return an active session.");
        return;
      }

      const staffCheck = await supabase.rpc("is_wekala_staff");
      if (staffCheck.error) {
        await supabase.auth.signOut({ scope: "local" });
        setErrorMessage(`Could not verify staff access: ${staffCheck.error.message}`);
        return;
      }
      if (staffCheck.data !== true) {
        await supabase.auth.signOut({ scope: "local" });
        setErrorMessage("Not an approved staff account");
        return;
      }

      router.replace("/(staff)/intake");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Sign-in failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (checking) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#115e59" />
        <Text style={styles.helperText}>Checking staff session…</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.card}>
        <Text style={styles.brand}>WEKALA / STAFF</Text>
        <Text style={styles.title}>Sign in</Text>
        <Text style={styles.subtitle}>Use your approved WekalaOS staff account.</Text>

        {!isSupabaseConfigured && (
          <View style={styles.warningBox}>
            <Text style={styles.warningText}>
              Supabase env vars are missing. Copy .env.example to .env and restart Expo.
            </Text>
          </View>
        )}

        <Text style={styles.label}>Email</Text>
        <TextInput
          style={styles.input}
          value={email}
          onChangeText={setEmail}
          placeholder="staff@example.com"
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          editable={!busy}
        />

        <Text style={styles.label}>Password</Text>
        <TextInput
          style={styles.input}
          value={password}
          onChangeText={setPassword}
          placeholder="Password"
          secureTextEntry
          autoCapitalize="none"
          autoComplete="password"
          editable={!busy}
        />

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

        <Pressable
          style={[styles.button, busy && styles.buttonDisabled]}
          onPress={handleSignIn}
          disabled={busy}
        >
          <Text style={styles.buttonText}>{busy ? "Signing in…" : "Sign in"}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#f5f5f4",
    justifyContent: "center",
    padding: 20,
  },
  center: {
    flex: 1,
    backgroundColor: "#f5f5f4",
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
  },
  helperText: {
    fontSize: 16,
    color: "#44403c",
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 24,
    gap: 10,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 2,
  },
  brand: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 1.8,
    color: "#115e59",
  },
  title: {
    fontSize: 32,
    fontWeight: "800",
    color: "#1c1917",
  },
  subtitle: {
    fontSize: 15,
    color: "#57534e",
    marginBottom: 8,
  },
  warningBox: {
    backgroundColor: "#fef3c7",
    borderRadius: 12,
    padding: 12,
  },
  warningText: {
    color: "#92400e",
    fontSize: 14,
    fontWeight: "600",
  },
  label: {
    fontSize: 15,
    fontWeight: "600",
    color: "#292524",
    marginTop: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: "#d6d3d1",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 17,
    backgroundColor: "#fafaf9",
    minHeight: 52,
  },
  errorText: {
    color: "#b91c1c",
    fontSize: 15,
    fontWeight: "600",
    marginTop: 4,
  },
  button: {
    backgroundColor: "#134e4a",
    borderRadius: 14,
    minHeight: 56,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 12,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "700",
  },
});
