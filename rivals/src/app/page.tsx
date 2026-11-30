import { Root } from "@/components/Root";
import { Landing } from "@/components/Landing";

export default function Home() {
  return (
    <>
      <div className="rv-only-phone">
        <Root />
      </div>
      <div className="rv-only-desktop">
        <Landing />
      </div>
    </>
  );
}
