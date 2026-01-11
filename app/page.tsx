"use client";

import { useState, useEffect, useCallback } from "react";

// Contract ABI - only the functions we need
const STAKING_ABI = [
  "function stakeExists(address addr) view returns (bool)",
  "function viewStake(address addr) view returns (tuple(address addr, uint256 created, uint256 expire, uint256 amountWithIntrest, uint256 amountWithPenalty, uint256 apy, uint256 baseAmount))",
  "function canWithdraw(address addr) view returns (bool)",
  "function claim() returns (bool)",
  "function claimWithPenalty() returns (bool)",
];

// UPDATE THIS with your contract address
const CONTRACT_ADDRESS = "0xF579821470738BC4d41C0A366489c0b7e011900C";

interface StakeInfo {
  addr: string;
  created: bigint;
  expire: bigint;
  amountWithIntrest: bigint;
  amountWithPenalty: bigint;
  apy: bigint;
  baseAmount: bigint;
}

declare global {
  interface Window {
    ethereum?: {
      request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
      on: (event: string, callback: (...args: unknown[]) => void) => void;
      removeListener: (event: string, callback: (...args: unknown[]) => void) => void;
    };
  }
}

export default function EmergencyWithdraw() {
  const [account, setAccount] = useState<string | null>(null);
  const [stakeInfo, setStakeInfo] = useState<StakeInfo | null>(null);
  const [canClaimWithoutPenalty, setCanClaimWithoutPenalty] = useState(false);
  const [loading, setLoading] = useState(false);
  const [txStatus, setTxStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const formatAmount = (amount: bigint) => {
    const num = Number(amount) / 1e18;
    return num.toLocaleString(undefined, { maximumFractionDigits: 4 });
  };

  const formatDate = (timestamp: bigint) => {
    return new Date(Number(timestamp) * 1000).toLocaleString();
  };

  const formatApy = (apy: bigint) => {
    return (Number(apy) / 100).toFixed(2);
  };

  const getContract = async (withSigner = false) => {
    if (!window.ethereum) throw new Error("No wallet found");
    const { ethers } = await import("ethers");
    const provider = new ethers.BrowserProvider(window.ethereum);
    if (withSigner) {
      const signer = await provider.getSigner();
      return new ethers.Contract(CONTRACT_ADDRESS, STAKING_ABI, signer);
    }
    return new ethers.Contract(CONTRACT_ADDRESS, STAKING_ABI, provider);
  };

  const loadStakeInfo = useCallback(async (address: string) => {
    try {
      setError(null);
      const contract = await getContract();

      const exists = await contract.stakeExists(address);
      if (!exists) {
        setStakeInfo(null);
        setCanClaimWithoutPenalty(false);
        return;
      }

      const stake = await contract.viewStake(address);
      setStakeInfo({
        addr: stake.addr,
        created: stake.created,
        expire: stake.expire,
        amountWithIntrest: stake.amountWithIntrest,
        amountWithPenalty: stake.amountWithPenalty,
        apy: stake.apy,
        baseAmount: stake.baseAmount,
      });

      try {
        const canWithdraw = await contract.canWithdraw(address);
        setCanClaimWithoutPenalty(canWithdraw);
      } catch {
        setCanClaimWithoutPenalty(false);
      }
    } catch (err) {
      console.error("Error loading stake:", err);
      setError("Failed to load stake information");
    }
  }, []);

  const connectWallet = async () => {
    if (!window.ethereum) {
      setError("Please install MetaMask or another Web3 wallet");
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const accounts = (await window.ethereum.request({
        method: "eth_requestAccounts",
      })) as string[];

      if (accounts.length > 0) {
        setAccount(accounts[0]);
        await loadStakeInfo(accounts[0]);
      }
    } catch (err) {
      console.error("Connection error:", err);
      setError("Failed to connect wallet");
    } finally {
      setLoading(false);
    }
  };

  const handleClaim = async (withPenalty: boolean) => {
    try {
      setLoading(true);
      setTxStatus("Preparing transaction...");
      setError(null);

      const contract = await getContract(true);

      setTxStatus("Please confirm in your wallet...");
      const tx = withPenalty ? await contract.claimWithPenalty() : await contract.claim();

      setTxStatus("Transaction submitted. Waiting for confirmation...");
      await tx.wait();

      setTxStatus("Withdrawal successful!");
      setStakeInfo(null);

      setTimeout(() => setTxStatus(null), 5000);
    } catch (err: unknown) {
      console.error("Claim error:", err);
      const errorMessage = err instanceof Error ? err.message : "Transaction failed";
      if (errorMessage.includes("user rejected")) {
        setError("Transaction cancelled by user");
      } else if (errorMessage.includes("Premature")) {
        setError("Cannot withdraw yet - stake has not expired");
      } else if (errorMessage.includes("Suspended")) {
        setError("Your stake is currently suspended");
      } else {
        setError(errorMessage);
      }
      setTxStatus(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (window.ethereum) {
      const handleAccountsChanged = (accounts: unknown) => {
        const accs = accounts as string[];
        if (accs.length > 0) {
          setAccount(accs[0]);
          loadStakeInfo(accs[0]);
        } else {
          setAccount(null);
          setStakeInfo(null);
        }
      };

      window.ethereum.on("accountsChanged", handleAccountsChanged);
      return () => {
        window.ethereum?.removeListener("accountsChanged", handleAccountsChanged);
      };
    }
  }, [loadStakeInfo]);

  const isExpired = stakeInfo && Number(stakeInfo.expire) * 1000 < Date.now();
  const penaltyAmount =
    stakeInfo && stakeInfo.baseAmount > stakeInfo.amountWithPenalty
      ? stakeInfo.baseAmount - stakeInfo.amountWithPenalty
      : BigInt(0);

  return (
    <div className="min-h-screen bg-[#0a0a0b] text-gray-100 font-sans">
      {/* Background gradient */}
      <div className="fixed inset-0 bg-gradient-to-br from-[#0a0a0b] via-[#12121a] to-[#0a0a0b]" />
      <div className="fixed inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAwIiBoZWlnaHQ9IjIwMCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48ZGVmcz48cGF0dGVybiBpZD0iZ3JpZCIgd2lkdGg9IjQwIiBoZWlnaHQ9IjQwIiBwYXR0ZXJuVW5pdHM9InVzZXJTcGFjZU9uVXNlIj48cGF0aCBkPSJNIDQwIDAgTCAwIDAgMCA0MCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSJyZ2JhKDI1NSwyNTUsMjU1LDAuMDMpIiBzdHJva2Utd2lkdGg9IjEiLz48L3BhdHRlcm4+PC9kZWZzPjxyZWN0IHdpZHRoPSIxMDAlIiBoZWlnaHQ9IjEwMCUiIGZpbGw9InVybCgjZ3JpZCkiLz48L3N2Zz4=')] opacity-50" />

      <main className="relative z-10 max-w-lg mx-auto px-4 py-12">
        {/* Header */}
        <div className="text-center mb-10">

          <h1
            className="text-3xl font-bold tracking-tight mb-2"
            style={{ fontFamily: "system-ui, -apple-system, sans-serif" }}
          >
            RXCG Staking Withdrawal
          </h1>
          <p className="text-gray-500 text-sm">
            Use this page to withdraw your staked tokens
          </p>
        </div>

        {/* Main Card */}
        <div className="bg-[#141419] border border-gray-800/50 rounded-2xl overflow-hidden shadow-2xl shadow-black/50">
          {!account ? (
            /* Connect Wallet Section */
            <div className="p-8 text-center">
              <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-gradient-to-br from-blue-500/20 to-purple-500/20 flex items-center justify-center">
                <svg
                  className="w-8 h-8 text-blue-400"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M21 12a2.25 2.25 0 00-2.25-2.25H15a3 3 0 11-6 0H5.25A2.25 2.25 0 003 12m18 0v6a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 18v-6m18 0V9M3 12V9m18 0a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 9m18 0V6a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 6v3"
                  />
                </svg>
              </div>
              <h2 className="text-xl font-semibold mb-2">Connect Your Wallet</h2>
              <p className="text-gray-500 text-sm mb-6">
                Connect your wallet to view and withdraw your stake
              </p>
              <button
                onClick={connectWallet}
                disabled={loading}
                className="w-full py-3.5 px-6 bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-500 hover:to-blue-400 disabled:from-gray-600 disabled:to-gray-600 rounded-xl font-medium transition-all duration-200 shadow-lg shadow-blue-500/25 hover:shadow-blue-500/40 disabled:shadow-none"
              >
                {loading ? "Connecting..." : "Connect Wallet"}
              </button>
            </div>
          ) : !stakeInfo ? (
            /* No Stake Found */
            <div className="p-8 text-center">
              <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-gray-800 flex items-center justify-center">
                <svg
                  className="w-8 h-8 text-gray-500"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"
                  />
                </svg>
              </div>
              <h2 className="text-xl font-semibold mb-2">No Active Stake</h2>
              <p className="text-gray-500 text-sm mb-4">
                Connected: {account.slice(0, 6)}...{account.slice(-4)}
              </p>
              <p className="text-gray-600 text-xs">
                No stake found for this address
              </p>
            </div>
          ) : (
            /* Stake Info & Withdraw */
            <div>
              {/* Account Header */}
              <div className="px-6 py-4 border-b border-gray-800/50 flex items-center justify-between">
                <span className="text-gray-500 text-sm">Connected</span>
                <span className="font-mono text-sm text-gray-300">
                  {account.slice(0, 6)}...{account.slice(-4)}
                </span>
              </div>

              {/* Stake Details */}
              <div className="p-6 space-y-4">
                {/* Status Badge */}
                <div className="flex justify-center mb-2">
                  {isExpired ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-medium">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      Ready to Claim
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-medium">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                      Stake Active
                    </span>
                  )}
                </div>

                {/* Amount Display */}
                <div className="text-center py-4">
                  <p className="text-gray-500 text-xs uppercase tracking-wider mb-1">
                    Staked Amount
                  </p>
                  <p className="text-3xl font-bold tracking-tight">
                    {formatAmount(stakeInfo.baseAmount)}
                    <span className="text-lg text-gray-500 ml-2">RXCG</span>
                  </p>
                  <p className="text-gray-600 text-sm mt-1">
                    {formatApy(stakeInfo.apy)}% APY
                  </p>
                </div>

                {/* Info Grid */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-[#1a1a22] rounded-xl p-4">
                    <p className="text-gray-500 text-xs mb-1">Expires</p>
                    <p className="text-sm font-medium">
                      {formatDate(stakeInfo.expire)}
                    </p>
                  </div>
                  <div className="bg-[#1a1a22] rounded-xl p-4">
                    <p className="text-gray-500 text-xs mb-1">
                      {isExpired ? "You Receive" : "If Claimed Now"}
                    </p>
                    <p className="text-sm font-medium text-emerald-400">
                      {isExpired
                        ? formatAmount(stakeInfo.amountWithIntrest)
                        : formatAmount(stakeInfo.amountWithPenalty)}{" "}
                      RXCG
                    </p>
                  </div>
                </div>

                {/* Penalty Warning */}
                {!isExpired && penaltyAmount > 0 && (
                  <div className="bg-red-500/5 border border-red-500/20 rounded-xl p-4">
                    <div className="flex items-start gap-3">
                      <svg
                        className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                        />
                      </svg>
                      <div>
                        <p className="text-red-400 font-medium text-sm">
                          Early Withdrawal Penalty
                        </p>
                        <p className="text-red-400/70 text-xs mt-1">
                          Withdrawing now will cost you{" "}
                          <span className="font-semibold">
                            {formatAmount(penaltyAmount)} RXCG
                          </span>{" "}
                          in penalties
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="p-6 pt-2 space-y-3">
                {isExpired || canClaimWithoutPenalty ? (
                  <button
                    onClick={() => handleClaim(false)}
                    disabled={loading}
                    className="w-full py-3.5 px-6 bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 disabled:from-gray-600 disabled:to-gray-600 rounded-xl font-medium transition-all duration-200 shadow-lg shadow-emerald-500/25 hover:shadow-emerald-500/40 disabled:shadow-none"
                  >
                    {loading ? "Processing..." : "Claim Tokens"}
                  </button>
                ) : (
                  <button
                    onClick={() => handleClaim(true)}
                    disabled={loading}
                    className="w-full py-3.5 px-6 bg-gradient-to-r from-amber-600 to-orange-500 hover:from-amber-500 hover:to-orange-400 disabled:from-gray-600 disabled:to-gray-600 rounded-xl font-medium transition-all duration-200 shadow-lg shadow-amber-500/25 hover:shadow-amber-500/40 disabled:shadow-none"
                  >
                    {loading
                      ? "Processing..."
                      : `Claim with Penalty (${formatAmount(stakeInfo.amountWithPenalty)} RXCG)`}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Status Messages */}
          {(txStatus || error) && (
            <div className="px-6 pb-6">
              {txStatus && (
                <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-4 flex items-center gap-3">
                  <svg
                    className="w-5 h-5 text-blue-400 animate-spin"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    />
                  </svg>
                  <span className="text-blue-400 text-sm">{txStatus}</span>
                </div>
              )}
              {error && (
                <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4 flex items-center gap-3">
                  <svg
                    className="w-5 h-5 text-red-400 flex-shrink-0"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                  <span className="text-red-400 text-sm">{error}</span>
                </div>
              )}
            </div>
          )}
        </div>


      </main>
    </div>
  );
}