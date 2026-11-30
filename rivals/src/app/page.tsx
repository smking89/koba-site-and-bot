import { RivalsApp } from "@/components/RivalsApp";
import { Landing } from "@/components/Landing";

export default function Home() {
  return (
    <>
      <div className="rv-only-phone">
        <RivalsApp />
      </div>
      <div className="rv-only-desktop">
        <Landing />
      </div>
    </>
  );
}
