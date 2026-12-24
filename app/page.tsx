import { VStack, HStack } from "@astryxdesign/core/Stack";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import Wordmark from "@/components/Wordmark";
import GarmentTile from "@/components/GarmentTile";
import Magnetic from "@/components/motion/Magnetic";
import SpotlightArea from "@/components/motion/SpotlightArea";
import { REPO_URL } from "@/components/AppShell";
import { rulesLastChecked } from "@/lib/occasions";
import { longDate } from "@/lib/dates";
import type { Tile } from "@/lib/garments";

const STEPS: { title: string; body: string; tile: Tile }[] = [
  {
    title: "Add your clothes",
    body: "Type in what you own: type, color, pattern, size and fit. For example, blue jeans, straight fit, 30W × 32L.",
    tile: { kind: "jeans", colorName: "blue", colorHex: "#24346B", backdrop: "sky" },
  },
  {
    title: "Pick an occasion, get outfits",
    body: "Choose casual, business, formal, date, athletic or streetwear. Get today's outfit or a plan for the whole week, built from published dress-code guides, with fewer repeats.",
    tile: { kind: "hoodie", colorName: "cobalt", colorHex: "#2E55D9", backdrop: "mustard" },
  },
  {
    title: "Replace what wears out",
    body: "Coming next: see which size fits you at other brands, from their size charts and your measurements, then open the listing on the store's own site to buy.",
    tile: { kind: "sneaker", colorName: "white", colorHex: "#FAFAF7", backdrop: "olive" },
  },
];

export default function Home() {
  return (
    <VStack gap={10}>
      <SpotlightArea>
      <VStack gap={6} hAlign="center">
        <Heading level={1}>
          <VisuallyHidden>Wardrobe: outfits from clothes you already own</VisuallyHidden>
        </Heading>
        <Wordmark />
        <VStack gap={3} hAlign="center">
          <Heading level={2} type="display-3" justify="center" textWrap="balance">
            Get dressed from what you already own
          </Heading>
          <Text type="body" color="secondary" justify="center" textWrap="balance">
            A free planner for your closet. Nothing to sign up for: your clothes and measurements are saved in
            this browser only. Try it with the example wardrobe, then add your own.
          </Text>
        </VStack>
        <HStack gap={3} wrap="wrap" hAlign="center">
          <Magnetic><Button label="See today's outfit" variant="primary" href="/today" /></Magnetic>
          <Button label="Plan my week" variant="secondary" href="/week" />
          <Button label="Source on GitHub" variant="ghost" href={REPO_URL} />
        </HStack>
      </VStack>
      </SpotlightArea>

      <VStack gap={6}>
        <Heading level={2}>How it works</Heading>
        <Grid columns={{ minWidth: 260, max: 3 }} gap={8}>
          {STEPS.map((s, i) => (
            <VStack key={s.title} gap={3}>
              <GarmentTile tile={s.tile} size={88} />
              <Heading level={3}>{`${i + 1}. ${s.title}`}</Heading>
              <Text type="body" color="secondary">{s.body}</Text>
            </VStack>
          ))}
        </Grid>
      </VStack>

      <Text type="supporting" color="secondary" justify="center">{`Rules last checked: ${longDate(rulesLastChecked())}`}</Text>
    </VStack>
  );
}
