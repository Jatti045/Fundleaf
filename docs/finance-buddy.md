# Finance Buddy

Open **Profile → Finance Buddy → AI provider** in an enabled native build.

- **ChatGPT** uses the existing eligible plan connection. Sign in and choose an available model.
- **OpenAI (ChatGPT), Anthropic (Claude) or Mistral** use your own API key. Open the key row, paste the key, tap **Verify and save key**, then choose a supported chat model. The provider checks the key by listing models. API usage can incur charges. Consumer Claude sign-in is unavailable.
- **On device** uses Gemma 4 E2B. On a compatible phone tap **Download Gemma** once and keep Fundleaf open. The 3.1 GB file needs about 3.7 GB free. Wi-Fi is recommended. Fundleaf verifies the download and selects the model automatically. The phone needs a 64-bit build and at least 5 GB of physical RAM. Actual performance and available memory vary.

Enable **Share monthly summary** for the selected cloud connection or **Use monthly summary** for local generation. Ask a question in the Buddy tab. Fundleaf needs internet to check availability and load the current month's report even when generation runs locally.

## Privacy and removal

A cloud request includes recent conversation turns and a limited summary with financial amounts, category labels and budgets. Keep identifying information out of questions. In on-device mode the model receives these inputs locally. Fundleaf never retries with a cloud model on a local error.

Switching providers clears the conversation and requires fresh consent. Turning summary use off cancels a pending reply but cannot recall a request already delivered. API keys are stored encrypted on this device for the signed-in Fundleaf user. Removing a key here does not revoke it at the provider.

The public [Gemma weights](https://huggingface.co/unsloth/gemma-4-E2B-it-GGUF) are cached in private app storage. They contain no user data. Use **Remove model** to reclaim space. If the system reclaims the cache, download the model again.

## Testing a native build

Enable the existing Finance Buddy client and server flags in a test environment and rebuild the native app. Expo Go cannot load the native modules. Test with synthetic financial data. Check small screens and both themes, cancellation and retry, cold restart, switching providers, account isolation, sign-out and deletion. Verify outbound destinations on a device. For local mode, check memory use, response latency, interruption, low storage and reinstallation before release.
