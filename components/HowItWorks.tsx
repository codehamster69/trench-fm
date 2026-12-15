export default function HowItWorks() {
  return (
    <section className="how" id="how-it-works">
      <h2>How it works</h2>
      <p className="lede">
        Solana&apos;s long tail moves too fast to stare at. Trench FM turns it into a radio station you can leave on: the music
        <b> is </b>the market, a DJ reads out what matters, and anyone can pay a few cents of SOL to put a token on air.
      </p>
      <div className="steps">
        <div className="step">
          <span className="num">01</span>
          <h3>Every trade becomes a note</h3>
          <p>
            Every 30 seconds the station pulls Solana&apos;s trending and newest DEX pools from the CoinGecko onchain API. Each pool
            gets its own pitch. Its real 5-minute buys play as bright high notes and its sells as low thuds, at the rate they
            actually happened.
          </p>
          <ul>
            <li>Total 5-minute volume sets the tempo (70 to 150 BPM).</li>
            <li>Buy pressure and SOL&apos;s 24h change pick the key: major when buyers lead, minor when the trenches bleed.</li>
            <li>Overall activity opens the filter and thickens the hi-hats.</li>
          </ul>
        </div>
        <div className="step">
          <span className="num">02</span>
          <h3>The DJ cites every number</h3>
          <p>
            Between tracks the DJ voices short segments built only from the live numbers: top movers with real liquidity, fresh
            launches, buyers versus sellers, and &quot;thin ice&quot; warnings when volume dwarfs liquidity. Every caption has a{" "}
            <i>Source</i> link to the pool it came from. No number is invented.
          </p>
        </div>
        <div className="step">
          <span className="num">03</span>
          <h3>Requests settle on Solana</h3>
          <p>
            Paste any Solana token mint and pay 0.001 SOL with Phantom or any Solana Pay wallet. The mint rides in the
            transaction memo. The station reads its own wallet onchain, verifies the payment, looks the token up on CoinGecko
            (price, volume, liquidity, top pool, pool age, holder and authority checks where available) and cuts the music for a
            live segment, with a shout-out to the payer.
          </p>
        </div>
      </div>
      <h3 className="hood">Under the hood</h3>
      <table className="stack">
        <tbody>
          <tr>
            <td>CoinGecko API</td>
            <td>
              <code>/onchain/networks/solana/trending_pools</code>, <code>/new_pools</code>, <code>/tokens/&#123;mint&#125;</code>,{" "}
              <code>/tokens/&#123;mint&#125;/info</code>, <code>/simple/price</code>. Called server-side and cached, so the key never
              reaches the browser.
            </td>
          </tr>
          <tr>
            <td>Solana</td>
            <td>
              SystemProgram transfer plus SPL Memo instruction for requests; the server reads them back with{" "}
              <code>getSignaturesForAddress</code> and <code>getParsedTransactions</code>. Solana Pay URLs for mobile wallets.
            </td>
          </tr>
          <tr>
            <td>Audio</td>
            <td>Tone.js synths, scheduled from market events; browser speech synthesis for the DJ, ducking the music while it talks.</td>
          </tr>
          <tr>
            <td>App</td>
            <td>Next.js on Vercel. Open source.</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}
