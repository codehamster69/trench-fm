export default function HowItWorks() {
  return (
    <section className="how" id="how-it-works">
      <h2>How it works</h2>
      <p className="lede">
        Paste a wallet and Trench FM plays what you hold. It stays quiet until one of your tokens needs a look. With no wallet,
        it plays Solana&apos;s trending pools instead.
      </p>
      <ol className="steps">
        <li>
          <h3>Your tokens become the music</h3>
          <p>
            We read the wallet&apos;s balances from Solana (read only, no signature) and price each token with CoinGecko. Every
            real buy in a token&apos;s top pool plays a high note and every sell a low one. Trading volume sets the tempo, and
            buy pressure picks a major or minor key.
          </p>
        </li>
        <li>
          <h3>It only speaks when it matters</h3>
          <p>
            A short voice alert, and a notification if you turn them on, when a token you hold moves 8% in five minutes or 20%
            in an hour, when sells outnumber buys two to one, or when your position is large next to the pool&apos;s liquidity.
            Each alert links to its pool.
          </p>
        </li>
        <li>
          <h3>Anyone can put a token on air</h3>
          <p>
            Send 0.001 SOL with a token&apos;s mint in the memo. The station reads the payment back from its own wallet and the
            DJ covers that token. It runs on devnet, so you can try it for free.
          </p>
        </li>
      </ol>
      <h3 className="hood">Under the hood</h3>
      <table className="stack">
        <tbody>
          <tr>
            <td>CoinGecko API</td>
            <td>
              <code>/onchain/networks/solana/tokens/multi</code>, <code>/trending_pools</code>, <code>/new_pools</code>,{" "}
              <code>/tokens/&#123;mint&#125;</code>, <code>/tokens/&#123;mint&#125;/info</code>, <code>/simple/price</code>. Called
              server-side and cached, so the key never reaches the browser.
            </td>
          </tr>
          <tr>
            <td>Solana</td>
            <td>
              <code>getParsedTokenAccountsByOwner</code> for holdings (SPL Token and Token-2022). Requests are a SystemProgram
              transfer plus an SPL Memo, read back with <code>getSignaturesForAddress</code>. Solana Pay for mobile wallets.
            </td>
          </tr>
          <tr>
            <td>Audio</td>
            <td>Tone.js synths scheduled from trades, and browser speech for alerts.</td>
          </tr>
          <tr>
            <td>App</td>
            <td>Next.js on Vercel, installable, with notifications through a service worker. Open source.</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}
