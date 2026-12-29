import { Alert, Button, Code, Group, List, Modal, Stack, Tabs, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconCopy } from "@tabler/icons-react";

import { copyToClipboard } from ".";
import { defaultNotificationProps } from "../config";
import { isInstalledApp } from "../../device";

// Mantine lays each step out as one unbreakable box, which overflows on phones.
const wrapSteps = { itemWrapper: { display: "inline" }, itemLabel: { display: "inline" } };

interface PhoneSetupModalProps {
    opened: boolean;
    onClose: () => void;
    feedName: string;
    secret: string;
}

export const shortcutAddress = (origin: string, feedName: string, secret: string, from?: string) =>
    `${origin}/api/feeds/${encodeURIComponent(feedName)}?secret=${encodeURIComponent(secret)}${from ? `&from=${from}` : ""}`;

function ShortcutSteps({ address, name, visibility }: { address: string; name: string; visibility: string }) {
    const copy = () =>
        copyToClipboard(address).then(() =>
            notifications.show({ message: "Address copied!", ...defaultNotificationProps }),
        );
    return (
        <Stack gap="sm">
            <Group gap="xs">
                <Button size="xs" leftSection={<IconCopy size={14} />} onClick={copy}>
                    Copy shortcut address
                </Button>
                <Text size="xs" c="dimmed">
                    It contains this feed’s secret, so keep it private.
                </Text>
            </Group>
            <List type="ordered" size="sm" spacing="xs" styles={wrapSteps}>
                <List.Item>
                    Open the <b>Shortcuts</b> app, tap <b>+</b> and name the shortcut <b>{name}</b>.
                </List.Item>
                <List.Item>{visibility}</List.Item>
                <List.Item>
                    Add <b>Repeat with Each</b> and set it to repeat with <b>Shortcut Input</b>.
                </List.Item>
                <List.Item>
                    Inside the repeat, add <b>Get Contents of URL</b> and paste the address.
                </List.Item>
                <List.Item>
                    Show its options: set Method to <b>POST</b> and Request Body to <b>Form</b>.
                </List.Item>
                <List.Item>
                    Add a field of type <b>File</b>, name it <Code>file</Code>, and choose <b>Repeat Item</b> as its value.
                </List.Item>
                <List.Item>
                    After the repeat, add <b>Show Notification</b> with the text “Sent”.
                </List.Item>
            </List>
        </Stack>
    );
}

export function PhoneSetupModal({ opened, onClose, feedName, secret }: PhoneSetupModalProps) {
    const { origin, protocol } = window.location;
    return (
        <Modal title="Set up iPhone sharing" opened={opened} onClose={onClose} size="lg">
            {protocol !== "https:" && (
                <Alert color="yellow" mb="md">
                    You opened Paste Feed at its home address, so this would only work at home, without notifications.
                    Open the public https address first.
                </Alert>
            )}
            <Tabs defaultValue="send" styles={{ tab: { paddingInline: "0.6rem" } }}>
                <Tabs.List mb="md">
                    <Tabs.Tab value="send">iPhone to Mac</Tabs.Tab>
                    <Tabs.Tab value="receive">Mac to iPhone</Tabs.Tab>
                    <Tabs.Tab value="mac">Finder</Tabs.Tab>
                </Tabs.List>
                <Tabs.Panel value="send">
                    <Text size="sm" mb="sm">
                        Adds this feed to the iPhone share menu. Open this page on the iPhone to copy the address there.
                    </Text>
                    <ShortcutSteps
                        address={shortcutAddress(origin, feedName, secret, "iphone")}
                        name="Send to Mac"
                        visibility="Open its details (ⓘ) and turn on Show in Share Sheet."
                    />
                </Tabs.Panel>
                <Tabs.Panel value="receive">
                    <Text size="sm" mb="sm">
                        Get a notification when a file arrives, then save it from the feed.
                    </Text>
                    {isInstalledApp() ? (
                        <Text size="sm">
                            You are in the Home Screen app. Close this window and tap the bell to turn on notifications.
                        </Text>
                    ) : (
                        <List type="ordered" size="sm" spacing="xs" styles={wrapSteps}>
                            <List.Item>
                                Open this feed in <b>Safari</b> on the iPhone, tap <b>Share</b>, then <b>Add to Home Screen</b>.
                            </List.Item>
                            <List.Item>
                                Open it from the new icon. If it asks for a PIN, go to this feed on your Mac, point at the
                                link button, choose <b>Set Temporary PIN</b>, and enter it on the iPhone within 2 minutes.
                            </List.Item>
                            <List.Item>
                                Tap the <b>bell</b> and allow notifications.
                            </List.Item>
                        </List>
                    )}
                </Tabs.Panel>
                <Tabs.Panel value="mac">
                    <Text size="sm" mb="sm">
                        Optional. Adds this feed to the right-click menu in Finder. You can also drop files on this page.
                    </Text>
                    <ShortcutSteps
                        address={shortcutAddress(origin, feedName, secret)}
                        name="Send to iPhone"
                        visibility="Open its details (ⓘ), turn on Use as Quick Action and select Finder."
                    />
                </Tabs.Panel>
            </Tabs>
        </Modal>
    );
}
