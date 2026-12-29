import { Image, Card } from "@mantine/core";

import { FeedItemContext } from ".";
import { useContext } from "react";
import { itemUrl } from "../";

export function FeedItemImageComponent() {
    const item = useContext(FeedItemContext);

    return (
        <Card.Section mt="sm">
            <Image src={itemUrl(item!)} />
        </Card.Section>
    );
}
