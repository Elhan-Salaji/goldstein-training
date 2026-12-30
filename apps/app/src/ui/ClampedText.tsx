/** Langer Text, nach drei Zeilen gekürzt und auf Wunsch ganz. */
import { useRef, useState } from 'react';
import {
  Platform,
  type StyleProp,
  Text,
  type TextInstance,
  type TextStyle,
  View,
} from 'react-native';
import { Button } from './components.tsx';
import { longTextProps, longTextStyle } from './long-text.ts';

const LINES = 3;

export function ClampedText({
  text,
  subject,
  style,
}: {
  text: string;
  /** Wozu der Text gehört, für den Namen des Buttons. */
  subject: string;
  style?: StyleProp<TextStyle>;
}) {
  const node = useRef<TextInstance>(null);
  const [open, setOpen] = useState(false);
  // null: noch nicht gemessen.
  const [long, setLong] = useState<boolean | null>(null);
  const web = Platform.OS === 'web';
  // Am Gerät zählt erst der ungekürzte Text die Zeilen, der Browser misst den Überstand.
  const clamp = !open && (web || long !== null);
  const label = open ? 'Weniger anzeigen' : 'Mehr anzeigen';

  return (
    <View>
      <Text
        ref={node}
        {...longTextProps}
        {...(clamp ? { numberOfLines: LINES } : {})}
        style={[style, longTextStyle]}
        onLayout={() => {
          if (!web || open) return;
          const element = node.current as unknown as {
            scrollHeight: number;
            clientHeight: number;
          };
          setLong(element.scrollHeight > element.clientHeight + 1);
        }}
        onTextLayout={(event) => {
          const count = event.nativeEvent.lines.length;
          setLong((known) => known ?? count > LINES);
        }}
      >
        {text}
      </Text>
      {long === true && (
        <Button
          label={label}
          expanded={open}
          accessibilityLabel={`${label}: ${subject}`}
          variant="quiet"
          onPress={() => {
            setOpen(!open);
          }}
        />
      )}
    </View>
  );
}
