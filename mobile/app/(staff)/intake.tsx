import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { submitItem, type PhotoAsset } from "../../lib/intake";
import { formatEgp } from "../../lib/format";
import { supabase } from "../../lib/supabase";
import { SIZES, type Seller } from "../../lib/types";

export default function IntakeScreen() {
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [loadingSellers, setLoadingSellers] = useState(true);
  const [sellerId, setSellerId] = useState<string>("");
  const [photo, setPhoto] = useState<PhotoAsset | null>(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState("");
  const [size, setSize] = useState<string>("M");
  const [priceText, setPriceText] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [createdSku, setCreatedSku] = useState<string | null>(null);
  const [createdPrice, setCreatedPrice] = useState<number>(0);

  useEffect(() => {
    let active = true;
    async function loadSellers() {
      if (!supabase) {
        if (active) {
          setErrorMessage("Supabase is not configured.");
          setLoadingSellers(false);
        }
        return;
      }
      const { data, error } = await supabase
        .from("sellers")
        .select("id,name,slug")
        .order("name", { ascending: true });
      if (!active) return;
      if (error) {
        setErrorMessage(`Could not load sellers: ${error.message}`);
      } else {
        const list = (data ?? []) as Seller[];
        setSellers(list);
        if (list.length > 0) setSellerId(list[0].id);
      }
      setLoadingSellers(false);
    }
    void loadSellers();
    return () => {
      active = false;
    };
  }, []);

  async function pickFromCamera() {
    setErrorMessage("");
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setErrorMessage("Camera permission is required to take a photo.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      quality: 0.85,
    });
    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      setPhoto({ uri: asset.uri, mimeType: asset.mimeType ?? "image/jpeg" });
    }
  }

  async function pickFromLibrary() {
    setErrorMessage("");
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setErrorMessage("Photo library permission is required to pick a photo.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
    });
    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      setPhoto({ uri: asset.uri, mimeType: asset.mimeType ?? "image/jpeg" });
    }
  }

  function resetForm() {
    setPhoto(null);
    setName("");
    setColor("");
    setSize("M");
    setPriceText("");
    setErrorMessage("");
    setCreatedSku(null);
  }

  async function handleSubmit() {
    setErrorMessage("");
    const seller = sellers.find((s) => s.id === sellerId);
    const trimmedName = name.trim();
    const trimmedColor = color.trim();
    const parsedPrice = Number(priceText.trim());

    if (!photo) {
      setErrorMessage("Add a photo of the item first.");
      return;
    }
    if (!seller) {
      setErrorMessage("Select a seller.");
      return;
    }
    if (!trimmedName) {
      setErrorMessage("Enter the item name.");
      return;
    }
    if (!trimmedColor) {
      setErrorMessage("Enter the item color.");
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setErrorMessage("Enter a valid price greater than 0 EGP.");
      return;
    }

    setBusy(true);
    try {
      const sku = await submitItem({
        seller,
        name: trimmedName,
        color: trimmedColor,
        size,
        price: parsedPrice,
        photo,
      });
      setCreatedPrice(parsedPrice);
      setCreatedSku(sku);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not save item.");
    } finally {
      setBusy(false);
    }
  }

  if (createdSku) {
    return (
      <View style={styles.confirmContainer}>
        <Text style={styles.confirmBadge}>ITEM SAVED</Text>
        <Text style={styles.confirmSku}>{createdSku}</Text>
        <Text style={styles.confirmPrice}>{formatEgp(createdPrice)}</Text>
        <Text style={styles.confirmHint}>Write or stick this SKU on the item tag.</Text>
        <Pressable style={styles.primaryButton} onPress={resetForm}>
          <Text style={styles.primaryButtonText}>Add another item</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.sectionTitle}>Photo</Text>
        <View style={styles.photoButtons}>
          <Pressable style={styles.secondaryButton} onPress={pickFromCamera} disabled={busy}>
            <Text style={styles.secondaryButtonText}>Take photo</Text>
          </Pressable>
          <Pressable style={styles.secondaryButton} onPress={pickFromLibrary} disabled={busy}>
            <Text style={styles.secondaryButtonText}>Choose library</Text>
          </Pressable>
        </View>
        {photo && <Image source={{ uri: photo.uri }} style={styles.preview} resizeMode="cover" />}

        <Text style={styles.sectionTitle}>Seller</Text>
        {loadingSellers ? (
          <ActivityIndicator color="#115e59" />
        ) : (
          <View style={styles.chipGrid}>
            {sellers.map((seller) => {
              const selected = seller.id === sellerId;
              return (
                <Pressable
                  key={seller.id}
                  style={[styles.chip, selected && styles.chipSelected]}
                  onPress={() => setSellerId(seller.id)}
                  disabled={busy}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                    {seller.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}

        <Text style={styles.sectionTitle}>Item name</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder="e.g. Vintage graphic tee"
          editable={!busy}
        />

        <Text style={styles.sectionTitle}>Color</Text>
        <TextInput
          style={styles.input}
          value={color}
          onChangeText={setColor}
          placeholder="e.g. Black"
          editable={!busy}
        />

        <Text style={styles.sectionTitle}>Size</Text>
        <View style={styles.chipGrid}>
          {SIZES.map((option) => {
            const selected = size === option;
            return (
              <Pressable
                key={option}
                style={[styles.sizeChip, selected && styles.chipSelected]}
                onPress={() => setSize(option)}
                disabled={busy}
              >
                <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{option}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.sectionTitle}>Price (EGP)</Text>
        <TextInput
          style={styles.input}
          value={priceText}
          onChangeText={setPriceText}
          placeholder="250"
          keyboardType="decimal-pad"
          editable={!busy}
        />

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

        <Pressable
          style={[styles.primaryButton, busy && styles.buttonDisabled]}
          onPress={handleSubmit}
          disabled={busy}
        >
          <Text style={styles.primaryButtonText}>{busy ? "Saving…" : "Save item"}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: "#f5f5f4" },
  container: { padding: 18, gap: 10, paddingBottom: 40 },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: "#1c1917", marginTop: 6 },
  photoButtons: { flexDirection: "row", gap: 12 },
  secondaryButton: {
    flex: 1,
    minHeight: 52,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#134e4a",
    backgroundColor: "#ffffff",
    justifyContent: "center",
    alignItems: "center",
  },
  secondaryButtonText: { color: "#134e4a", fontSize: 16, fontWeight: "700" },
  preview: {
    width: "100%",
    height: 260,
    borderRadius: 16,
    backgroundColor: "#e7e5e4",
    marginTop: 4,
  },
  chipGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#d6d3d1",
    backgroundColor: "#ffffff",
    justifyContent: "center",
  },
  sizeChip: {
    minWidth: 60,
    minHeight: 52,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#d6d3d1",
    backgroundColor: "#ffffff",
    justifyContent: "center",
    alignItems: "center",
  },
  chipSelected: { backgroundColor: "#134e4a", borderColor: "#134e4a" },
  chipText: { fontSize: 16, fontWeight: "700", color: "#292524" },
  chipTextSelected: { color: "#ffffff" },
  input: {
    minHeight: 54,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#d6d3d1",
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
    fontSize: 17,
  },
  errorText: { color: "#b91c1c", fontSize: 15, fontWeight: "600", marginTop: 6 },
  primaryButton: {
    minHeight: 58,
    borderRadius: 14,
    backgroundColor: "#134e4a",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 12,
    paddingHorizontal: 24,
  },
  buttonDisabled: { opacity: 0.6 },
  primaryButtonText: { color: "#ffffff", fontSize: 18, fontWeight: "800" },
  confirmContainer: {
    flex: 1,
    backgroundColor: "#ecfdf5",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    gap: 14,
  },
  confirmBadge: {
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 2,
    color: "#047857",
  },
  confirmSku: {
    fontSize: 44,
    fontWeight: "900",
    color: "#022c22",
    fontFamily: Platform.OS === "ios" ? "Courier" : "monospace",
  },
  confirmPrice: {
    fontSize: 24,
    fontWeight: "700",
    color: "#065f46",
  },
  confirmHint: {
    fontSize: 16,
    color: "#064e3b",
    textAlign: "center",
    marginBottom: 8,
  },
});
