import type { Metadata } from "next";
import { VStack } from "@astryxdesign/core/Stack";
import { Heading, Text } from "@astryxdesign/core/Text";

export const metadata: Metadata = { title: "Privacy" };

export default function Privacy() {
  return (
    <VStack gap={4} maxWidth={720}>
      <Heading level={1}>Privacy</Heading>
      <Text type="body">
        Draft, for the version in development. The app has no accounts. Your clothes, body measurements and
        outfit plans are stored in your own browser (IndexedDB) and are not sent to our server.
      </Text>
      <Text type="body">
        When the replacement search is added, the server will receive only the search itself (for example
        &ldquo;jeans, size 32 × 32, blue&rdquo;), never your measurements. It passes that search to the eBay
        Browse API and keeps no copy beyond a short cache.
      </Text>
      <Text type="body">
        The site sets no cookies, uses no analytics or session recording, and loads its fonts from this site,
        not from a third party. You can delete everything the app saved with one button once the wardrobe
        feature ships.
      </Text>
    </VStack>
  );
}
