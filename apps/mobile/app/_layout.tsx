/**
 * Root layout (T018): native stack, database open + migrate on start, theme.
 * Sync lifecycle (T053) runs in SyncProvider. Placeholder: app lock gate (T072).
 */
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AppProvider } from '../src/state/app';
import { SyncProvider } from '../src/state/sync';
import { useTheme } from '../src/ui/theme';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  const { colors, dark } = useTheme();
  const navTheme = dark ? DarkTheme : DefaultTheme;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider
        value={{
          ...navTheme,
          colors: {
            ...navTheme.colors,
            primary: colors.tint,
            background: colors.bg,
            card: colors.bg,
            text: colors.text,
          },
        }}
      >
        <StatusBar style="auto" />
        <AppProvider
          onReady={() => void SplashScreen.hideAsync().catch(() => undefined)}
          fallback={(error) =>
            error ? (
              <View
                style={{
                  flex: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 24,
                  backgroundColor: colors.bg,
                }}
              >
                <Text style={{ color: colors.text, fontSize: 17, textAlign: 'center' }}>
                  LEZE Notes could not open its database.{'\n\n'}
                  {error.message}
                </Text>
              </View>
            ) : null
          }
        >
          <SyncProvider>
            <Stack
              screenOptions={{
                headerTintColor: colors.tint,
                headerLargeTitleShadowVisible: false,
                headerShadowVisible: false,
                headerBackButtonDisplayMode: 'minimal',
                headerTitleStyle: { color: colors.text },
                headerLargeTitleStyle: { color: colors.text },
                contentStyle: { backgroundColor: colors.bg },
              }}
            >
              <Stack.Screen name="index" options={{ title: 'Notes', headerLargeTitle: true }} />
              <Stack.Screen name="folder/[...path]" options={{ headerLargeTitle: true }} />
              <Stack.Screen
                name="note/[id]"
                options={{ title: '', contentStyle: { backgroundColor: colors.editorBg } }}
              />
              <Stack.Screen
                name="search"
                options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade' }}
              />
              <Stack.Screen name="trash" options={{ title: 'Recently Deleted' }} />
              <Stack.Screen name="move" options={{ title: 'Move to…', presentation: 'modal' }} />
              <Stack.Screen name="settings/index" options={{ title: 'Settings' }} />
              <Stack.Screen name="settings/journal" options={{ title: 'Journal Folder' }} />
              <Stack.Screen name="settings/storage" options={{ title: 'Storage' }} />
            </Stack>
          </SyncProvider>
        </AppProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
