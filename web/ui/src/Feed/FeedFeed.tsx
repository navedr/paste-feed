import { useEffect, useState, useRef } from "react";

import { useParams, useSearchParams, useNavigate, useLocation } from "react-router-dom";

import { notifications } from "@mantine/notifications";

import { Menu, ActionIcon, Center, Group, rem, Button, Box } from "@mantine/core";

import {
    BreadCrumbComponent,
    PasteCardComponent,
    FeedItemsComponent,
    NotificationToggleComponent,
    copyToClipboard,
    FeedItemsComponentHandle,
} from "./Components";
import { defaultNotificationProps } from "./config";

import { IconDeviceMobile, IconLink, IconHash, IconRefresh } from "@tabler/icons-react";
import { PhoneSetupModal } from "./Components/PhoneSetupModal";
import { PinModal } from "./Components/PinModal";
import { PinRequest } from "./Components/PinRequest";
import { Connector } from "./FeedConnector";
import { ConfirmPopoverButton } from "./Components/ConfirmPopoverButton";

export function FeedFeed() {
    const { feedName } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams] = useSearchParams();
    const [secret, setSecret] = useState<string>("");
    const [uploadContainer, setUploadContainer] = useState<HTMLDivElement | null>(null);
    const [statusContainer, setStatusContainer] = useState<HTMLDivElement | null>(null);
    const [empty, setEmpty] = useState<boolean>(false);

    const [pinModalOpen, setPinModalOpen] = useState(false);
    const [phoneSetupOpen, setPhoneSetupOpen] = useState(false);
    const [authenticated, setAuthenticated] = useState<boolean | undefined>(undefined);
    const [vapid, setVapid] = useState<string | undefined>(undefined);

    const [fatal, setFatal] = useState(false);

    const feedItemsRef = useRef<FeedItemsComponentHandle>(null);

    if (!feedName) {
        navigate("/");
        return;
    }

    // If secret is sent as part of the URL params, authenticate the feed and
    // redirect to the URL without secret
    // Authenticating the feed will set the authorization cookie in browser
    // so subsequent calls will be authenticated
    useEffect(() => {
        const s = searchParams.get("secret");
        if (s) {
            Connector.AuthenticateFeed(feedName, s)
                .then(() => {
                    navigate("/" + feedName);
                })
                .catch(e => console.log(e));
        }
    }, [searchParams, feedName, secret]);

    // Get current feed over http without web-socket to fetch feed secret
    // As websocket doesn't send current cookie, we have to perform a regular
    // http request first to get the secret
    useEffect(() => {
        if (!secret && !searchParams.get("secret")) {
            Connector.GetFeed(feedName)
                .then(f => {
                    if (f && f.secret) {
                        setSecret(f.secret);
                        setVapid(f.vapidpublickey);
                        setAuthenticated(true);
                    }
                })
                .catch(e => {
                    console.log(e);
                    if (e.status === 401) {
                        setAuthenticated(false);
                    } else {
                        setFatal(e.message);
                    }
                });
        }
    }, [secret, feedName, location]);

    const copyLink = () => {
        const link = window.location.href + "?secret=" + secret;
        copyToClipboard(link);
        notifications.show({
            message: "Link Copied!",
            ...defaultNotificationProps,
        });
    };

    const setPIN = (pin: string) => {
        Connector.SetPIN(feedName, pin)
            .then(() => {
                notifications.show({ message: "PIN set", ...defaultNotificationProps });
                setPinModalOpen(false);
            })
            .catch(e => {
                notifications.show({ message: e.message, color: "red", ...defaultNotificationProps });
                setPinModalOpen(false);
            });
    };

    const sendPIN = (e: string) => {
        Connector.AuthenticateFeed(feedName, e)
            .then(s => {
                setSecret(s.toString());
                setAuthenticated(true);
            })
            .catch(e => {
                notifications.show({ message: e.message, color: "red", ...defaultNotificationProps });
            });
    };

    const deleteAll = () => {
        Connector.EmptyFeed(feedName);
    };

    const refreshFeed = () => {
        feedItemsRef.current?.refreshItems();
        notifications.show({ message: "Feed refreshed!", ...defaultNotificationProps });
    };

    if (authenticated === false) {
        return <PinRequest sendPIN={sendPIN} />;
    }

    if (fatal) {
        return <Center>{fatal}</Center>;
    }

    return (
        <Box>
            {authenticated === true && (
                <>
                    <Group justify="space-between" align="center" gap="sm" mt="md" mb="md">
                        <BreadCrumbComponent />
                        <Group gap="xs" justify="flex-end">
                            <div ref={setStatusContainer} />
                            {!empty && (
                                <ConfirmPopoverButton
                                    onConfirm={deleteAll}
                                    buttonTitle="Delete All"
                                    message="Do you really want to delete everything ?">
                                    <Button size="xs" variant="outline" color="red">
                                        Empty
                                    </Button>
                                </ConfirmPopoverButton>
                            )}
                            <div ref={setUploadContainer} />
                            <ActionIcon size="md" variant="outline" aria-label="Menu" onClick={refreshFeed}>
                                <IconRefresh style={{ width: "70%", height: "70%" }} stroke={1.5} />
                            </ActionIcon>
                            {vapid && <NotificationToggleComponent vapid={vapid} feedName={feedName} />}
                            <ActionIcon
                                size="md"
                                variant="outline"
                                aria-label="Set up iPhone sharing"
                                title="Set up iPhone sharing"
                                onClick={() => setPhoneSetupOpen(true)}>
                                <IconDeviceMobile style={{ width: "70%", height: "70%" }} stroke={1.5} />
                            </ActionIcon>
                            <Menu trigger="hover" position="bottom-end" withArrow arrowPosition="center">
                                <Menu.Target>
                                    <ActionIcon size="md" variant="outline" aria-label="Menu" onClick={copyLink}>
                                        <IconLink style={{ width: "70%", height: "70%" }} stroke={1.5} />
                                    </ActionIcon>
                                </Menu.Target>
                                <Menu.Dropdown>
                                    <Menu.Item
                                        leftSection={<IconLink style={{ width: rem(14), height: rem(14) }} />}
                                        onClick={copyLink}>
                                        Copy Permalink
                                    </Menu.Item>
                                    <Menu.Item
                                        leftSection={<IconHash style={{ width: rem(14), height: rem(14) }} />}
                                        onClick={() => setPinModalOpen(true)}>
                                        Set Temporary PIN
                                    </Menu.Item>
                                </Menu.Dropdown>
                            </Menu>
                        </Group>
                    </Group>
                    <PhoneSetupModal
                        opened={phoneSetupOpen}
                        onClose={() => setPhoneSetupOpen(false)}
                        feedName={feedName}
                        secret={secret}
                    />
                    <PinModal opened={pinModalOpen} setOpened={() => setPinModalOpen(false)} setPIN={setPIN} />

                    <PasteCardComponent key={feedName} uploadContainer={uploadContainer} onSaved={() => feedItemsRef.current?.refreshItems()} />

                    <FeedItemsComponent ref={feedItemsRef} feedName={feedName} secret={secret} setEmpty={setEmpty} statusContainer={statusContainer} />
                </>
            )}
        </Box>
    );
}
