import { Tabs, useRouter } from "expo-router";
import { Pressable, StyleSheet, Text } from "react-native";
import { supabase } from "../../lib/supabase";

export default function StaffLayout() {
  const router = useRouter();

  async function handleSignOut() {
    if (supabase) {
      await supabase.auth.signOut({ scope: "local" });
    }
    router.replace("/");
  }

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: "#042f2e" },
        headerTintColor: "#ffffff",
        headerTitleStyle: { fontWeight: "700" },
        tabBarActiveTintColor: "#115e59",
        tabBarInactiveTintColor: "#78716c",
        tabBarStyle: { height: 64, paddingBottom: 8, paddingTop: 6 },
        tabBarLabelStyle: { fontSize: 14, fontWeight: "700" },
        headerRight: () => (
          <Pressable onPress={handleSignOut} style={styles.signOutBtn}>
            <Text style={styles.signOutText}>Sign out</Text>
          </Pressable>
        ),
      }}
    >
      <Tabs.Screen name="intake" options={{ title: "Intake" }} />
      <Tabs.Screen name="pos" options={{ title: "POS" }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  signOutBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 6,
  },
  signOutText: {
    color: "#ccfbf1",
    fontSize: 15,
    fontWeight: "600",
  },
});
