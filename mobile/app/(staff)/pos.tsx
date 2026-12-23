import { useState } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { formatEgp } from "../../lib/format";
import { supabase } from "../../lib/supabase";
import { PAYMENT_METHODS, type Item, type PaymentMethod } from "../../lib/types";

type ScannedItem = Pick<
  Item,
  "sku" | "name" | "color" | "size" | "price" | "image_url" | "status"
>;

export default function PosScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [skuInput, setSkuInput] = useState("");
  const [item, setItem] = useState<ScannedItem | null>(null);
  const [payment, setPayment] = useState<PaymentMethod>("cash");
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [statusKind, setStatusKind] = useState<"success" | "error" | "">("");

  async function lookupSku(rawCode: string) {
    const code = rawCode.trim().toUpperCase();
    if (!code || !supabase) {
      if (!supabase) {
        setStatusKind("error");
        setStatusMessage("Supabase is not configured.");
      }
      return;
    }

    setBusy(true);
    setScanning(false);
    setStatusMessage("");
    setStatusKind("");
    setSkuInput(code);

    try {
      const { data, error } = await supabase
        .from("items")
        .select("sku,name,color,size,price,image_url,status")
        .eq("sku", code)
        .maybeSingle<ScannedItem>();

      if (error) {
        setItem(null);
        setStatusKind("error");
        setStatusMessage(error.message);
        return;
      }

      if (!data || data.status !== "available") {
        setItem(null);
        setStatusKind("error");
        setStatusMessage("Not found or already sold");
        return;
      }

      setItem(data);
    } catch (err) {
      setItem(null);
      setStatusKind("error");
      setStatusMessage(err instanceof Error ? err.message : "Lookup failed.");
    } finally {
      setBusy(false);
    }
  }

  function handleBarcodeScanned(result: BarcodeScanningResult) {
    if (!scanning || busy) return;
    void lookupSku(result.data);
  }

  async function toggleScanner() {
    if (scanning) {
      setScanning(false);
      return;
    }
    if (!permission?.granted) {
      const next = await requestPermission();
      if (!next.granted) {
        setStatusKind("error");
        setStatusMessage("Camera permission is required to scan barcodes.");
        return;
      }
    }
    setStatusMessage("");
    setStatusKind("");
    setScanning(true);
  }

  async function handleSell() {
    if (!item || !supabase || busy) return;

    setBusy(true);
    setStatusMessage("");
    setStatusKind("");

    try {
      // Never update items.status directly; always use sell_item RPC.
      const { data, error } = await supabase.rpc("sell_item", {
        p_sku: item.sku,
        p_payment_method: payment,
      });

      if (error) {
        setStatusKind("error");
        setStatusMessage(error.message);
        return;
      }

      if (data === true) {
        setStatusKind("success");
        setStatusMessage("Sold");
      } else {
        setStatusKind("error");
        setStatusMessage("Not found or already sold");
      }
      setItem(null);
      setSkuInput("");
    } catch (err) {
      setStatusKind("error");
      setStatusMessage(err instanceof Error ? err.message : "Sale request failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Pressable style={styles.scanToggle} onPress={toggleScanner} disabled={busy}>
        <Text style={styles.scanToggleText}>{scanning ? "Close camera" : "Scan Code128 / QR"}</Text>
      </Pressable>

      {scanning && (
        <View style={styles.cameraWrap}>
          <CameraView
            style={styles.camera}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ["code128", "qr"] }}
            onBarcodeScanned={handleBarcodeScanned}
          />
        </View>
      )}

      <Text style={styles.label}>Or enter SKU</Text>
      <View style={styles.lookupRow}>
        <TextInput
          style={styles.skuInput}
          value={skuInput}
          onChangeText={(value) => {
            setSkuInput(value);
            setItem(null);
            setStatusMessage("");
            setStatusKind("");
          }}
          placeholder="NAF-AB12CD"
          autoCapitalize="characters"
          autoCorrect={false}
          editable={!busy}
        />
        <Pressable
          style={[styles.findButton, (busy || !skuInput.trim()) && styles.buttonDisabled]}
          onPress={() => lookupSku(skuInput)}
          disabled={busy || !skuInput.trim()}
        >
          <Text style={styles.findButtonText}>Find</Text>
        </Pressable>
      </View>

      {busy && <ActivityIndicator size="large" color="#115e59" style={styles.spinner} />}

      {statusMessage ? (
        <View
          style={[
            styles.statusBox,
            statusKind === "success" ? styles.statusSuccess : styles.statusError,
          ]}
        >
          <Text
            style={[
              styles.statusText,
              statusKind === "success" ? styles.statusSuccessText : styles.statusErrorText,
            ]}
          >
            {statusMessage}
          </Text>
        </View>
      ) : null}

      {item && (
        <View style={styles.itemCard}>
          {item.image_url ? (
            <Image source={{ uri: item.image_url }} style={styles.itemImage} resizeMode="contain" />
          ) : null}
          <Text style={styles.itemSku}>{item.sku}</Text>
          <Text style={styles.itemName}>{item.name}</Text>
          <Text style={styles.itemMeta}>
            Size {item.size} · {item.color}
          </Text>
          <Text style={styles.itemPrice}>{formatEgp(item.price)}</Text>

          <Text style={styles.label}>Payment method</Text>
          <View style={styles.paymentGrid}>
            {PAYMENT_METHODS.map((option) => {
              const selected = payment === option.key;
              return (
                <Pressable
                  key={option.key}
                  style={[styles.paymentChip, selected && styles.paymentChipSelected]}
                  onPress={() => setPayment(option.key)}
                  disabled={busy}
                >
                  <Text
                    style={[styles.paymentText, selected && styles.paymentTextSelected]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            style={[styles.sellButton, busy && styles.buttonDisabled]}
            onPress={handleSell}
            disabled={busy}
          >
            <Text style={styles.sellButtonText}>{busy ? "Selling…" : "Sell"}</Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 18, gap: 12, paddingBottom: 40, backgroundColor: "#f5f5f4", flexGrow: 1 },
  scanToggle: {
    minHeight: 58,
    borderRadius: 14,
    backgroundColor: "#134e4a",
    justifyContent: "center",
    alignItems: "center",
  },
  scanToggleText: { color: "#ffffff", fontSize: 18, fontWeight: "800" },
  cameraWrap: {
    height: 260,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#000000",
  },
  camera: { flex: 1 },
  label: { fontSize: 16, fontWeight: "700", color: "#1c1917", marginTop: 4 },
  lookupRow: { flexDirection: "row", gap: 10 },
  skuInput: {
    flex: 1,
    minHeight: 56,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#d6d3d1",
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
    fontSize: 20,
    fontWeight: "700",
    fontFamily: Platform.OS === "ios" ? "Courier" : "monospace",
  },
  findButton: {
    minWidth: 92,
    minHeight: 56,
    borderRadius: 12,
    backgroundColor: "#0f766e",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 18,
  },
  findButtonText: { color: "#ffffff", fontSize: 18, fontWeight: "700" },
  spinner: { marginVertical: 8 },
  statusBox: { borderRadius: 14, padding: 16, alignItems: "center" },
  statusSuccess: { backgroundColor: "#dcfce7" },
  statusError: { backgroundColor: "#fee2e2" },
  statusText: { fontSize: 22, fontWeight: "800", textAlign: "center" },
  statusSuccessText: { color: "#15803d" },
  statusErrorText: { color: "#b91c1c" },
  itemCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 18,
    gap: 10,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  itemImage: { width: "100%", height: 220, borderRadius: 12, backgroundColor: "#fafaf9" },
  itemSku: {
    fontSize: 15,
    fontWeight: "700",
    color: "#115e59",
    fontFamily: Platform.OS === "ios" ? "Courier" : "monospace",
  },
  itemName: { fontSize: 24, fontWeight: "800", color: "#1c1917" },
  itemMeta: { fontSize: 17, color: "#44403c" },
  itemPrice: { fontSize: 30, fontWeight: "900", color: "#042f2e" },
  paymentGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  paymentChip: {
    flexGrow: 1,
    minWidth: "45%",
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#d6d3d1",
    backgroundColor: "#fafaf9",
    justifyContent: "center",
    alignItems: "center",
  },
  paymentChipSelected: { backgroundColor: "#134e4a", borderColor: "#134e4a" },
  paymentText: { fontSize: 16, fontWeight: "700", color: "#292524" },
  paymentTextSelected: { color: "#ffffff" },
  sellButton: {
    minHeight: 62,
    borderRadius: 14,
    backgroundColor: "#15803d",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 8,
  },
  sellButtonText: { color: "#ffffff", fontSize: 22, fontWeight: "900" },
  buttonDisabled: { opacity: 0.55 },
});
