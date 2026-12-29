import { useState, useEffect } from "react";

import { ActionIcon } from "@mantine/core";
import { IconBell } from "@tabler/icons-react";
import { notifications } from "@mantine/notifications";

import { defaultNotificationProps } from "../config";

import { isIPhone } from "../../device";
import { CurrentSubscription, notificationsSupported, Subscribe } from "../../notifications";
import { Connector } from "../FeedConnector";

interface NotificationToggleProps {
    vapid: string;
    feedName: string;
}

export function NotificationToggleComponent({ vapid, feedName }: NotificationToggleProps) {
    const [notificationsOn, setNotificationsOn] = useState(false);
    const [loading, setLoading] = useState(false);

    // One browser subscription serves every feed, so ask the server about this feed.
    useEffect(() => {
        if (!notificationsSupported()) return;
        let disposed = false;
        setNotificationsOn(false);
        CurrentSubscription()
            .then(subscription => !!subscription && Connector.IsSubscribed(feedName, subscription.endpoint))
            .then(subscribed => !disposed && setNotificationsOn(subscribed))
            .catch(e => console.log(e));
        return () => {
            disposed = true;
        };
    }, [feedName]);

    if (!notificationsSupported()) return null;

    const toggleNotifications = async () => {
        setLoading(true);
        try {
            if (notificationsOn) {
                const subscription = await CurrentSubscription();
                if (subscription) await Connector.RemoveSubscription(feedName, subscription.toJSON());
                setNotificationsOn(false);
            } else {
                const subscription = await Subscribe(vapid);
                await Connector.AddSubscription(feedName, {
                    ...subscription.toJSON(),
                    ...(isIPhone() && { device: "iphone" }),
                });
                setNotificationsOn(true);
            }
        } catch (e) {
            console.log(e);
            notifications.show({ message: (e as Error).message, color: "red", ...defaultNotificationProps, autoClose: 6000 });
        } finally {
            setLoading(false);
        }
    };

    const label = notificationsOn ? "Turn off notifications" : "Turn on notifications";
    return (
        <ActionIcon
            size="md"
            variant={notificationsOn ? "filled" : "outline"}
            aria-label={label}
            title={label}
            onClick={toggleNotifications}
            loading={loading}>
            <IconBell style={{ width: "70%", height: "70%" }} stroke={1.5} />
        </ActionIcon>
    );
}
