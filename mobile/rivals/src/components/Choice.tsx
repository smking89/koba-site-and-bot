import { Pressable, Text, View } from "react-native";
import { color, font } from "@/theme";

/** A row of options where one is picked (platform, region, group size). */
export function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: color.soft, fontFamily: font.medium, fontSize: 13 }}>{label}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {options.map((option) => {
          const on = option.value === value;
          return (
            <Pressable key={option.value} onPress={() => onChange(option.value)} accessibilityRole="radio" accessibilityState={{ selected: on }}
              style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, backgroundColor: on ? "#fff" : color.surface2, borderWidth: 1, borderColor: on ? "#fff" : color.border }}>
              <Text style={{ fontFamily: font.bold, fontSize: 14, color: on ? "#000" : "#fff" }}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
