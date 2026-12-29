import { useEffect, useState } from "react";
import { Button } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconDownload, IconShare2 } from "@tabler/icons-react";

import { FeedItem, itemUrl } from "../";
import { defaultNotificationProps } from "../config";
import { canShareFiles } from "../../device";

export function SaveItemButton({ item }: { item: FeedItem }) {
    const [loading, setLoading] = useState(false);
    const [file, setFile] = useState<File | null>(null);

    useEffect(() => setFile(null), [item.name, item.date]);

    if (!canShareFiles()) {
        return (
            <Button
                component="a"
                href={itemUrl(item) + "?download=1"}
                size="xs"
                leftSection={<IconDownload size={14} />}
                variant="default">
                Download
            </Button>
        );
    }

    const share = async () => {
        let ready = file;
        try {
            if (!ready) {
                setLoading(true);
                const response = await fetch(itemUrl(item));
                if (!response.ok) throw new Error(`Status ${response.status}`);
                const blob = await response.blob();
                ready = new File([blob], item.name, { type: blob.type });
            }
            await navigator.share({ files: [ready] });
            setFile(null);
        } catch (e) {
            const { name } = e as Error;
            if (name === "AbortError") {
                setFile(null); // The share menu was closed.
            } else if (name === "NotAllowedError" && ready && !file) {
                // A large file took too long for the phone to still count the first tap.
                setFile(ready);
            } else {
                console.error(e);
                setFile(null);
                notifications.show({ message: "Could not open this file. Try again.", color: "red", ...defaultNotificationProps });
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <Button
            onClick={share}
            loading={loading}
            size="xs"
            leftSection={<IconShare2 size={14} />}
            variant={file ? "filled" : "default"}
            color={file ? "teal" : undefined}>
            {file ? "Ready: tap again" : "Save or share"}
        </Button>
    );
}
