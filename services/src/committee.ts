import "dotenv/config";
import {
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  erc20Abi,
  http,
  keccak256,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import official from "@bloxchain/contracts/official-deployed-addresses.json" with { type: "json" };
import {
  BasicFactory,
  resolveOfficialNetwork,
  assertNetworkIsOfficial,
  getOfficialBasicMint,
  basicFactorySendGasLimit,
  assertOwnedAccount,
  GuardController,
  MetaTransactionSigner,
  TxAction,
  EngineBlox,
  GUARD_CONTROLLER_FUNCTION_SELECTORS,
  GuardConfigActionType,
  encodeAddTargetToWhitelist,
  guardConfigBatchExecutionParams,
  getOfficialAddress,
  GAS_ENVELOPE,
  RuntimeRBAC,
  RoleConfigActionType,
  encodeAddFunctionToRole,
  roleConfigBatchExecutionParams,
  createBitmapFromActions,
  getBitValue,
  RUNTIME_RBAC_FUNCTION_SELECTORS,
  type OfficialAddressesFile,
} from "@bloxchain/sdk";

function env(name: string, fallback?: string): string {
  const value = process.env[name] || fallback;
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

const rpc = process.env.BLOXCHAIN_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
const owner = privateKeyToAccount(env("BLOXCHAIN_OWNER_PRIVATE_KEY") as Hex);
const broadcaster = privateKeyToAccount(env("BLOXCHAIN_BROADCASTER_PRIVATE_KEY") as Hex);
const publicClient = createPublicClient({ chain: sepolia, transport: http(rpc) });
const ownerWallet = createWalletClient({ account: owner, chain: sepolia, transport: http(rpc) });
const broadcasterWallet = createWalletClient({ account: broadcaster, chain: sepolia, transport: http(rpc) });

const network = resolveOfficialNetwork(official as unknown as OfficialAddressesFile, sepolia.id);
assertNetworkIsOfficial(network);

let account: Address;

const ERC20_TRANSFER_OPERATION = keccak256(toHex("ERC20_TRANSFER"));

async function signAsOwner(args: {
  handlerSelector: Hex;
  operationType: Hex;
  target: Address;
  executionSelector: Hex;
  executionParams: Hex;
  gasLimit: bigint;
}) {
  const reader = new GuardController(publicClient, ownerWallet, account, sepolia);
  const metaTxParams = await reader.createMetaTxParams(
    account,
    args.handlerSelector,
    TxAction.SIGN_META_REQUEST_AND_APPROVE,
    3600n,
    0n,
    owner.address,
  );
  const unsigned = await reader.generateUnsignedMetaTransactionForNew(
    owner.address,
    args.target,
    0n,
    args.gasLimit,
    args.operationType,
    args.executionSelector,
    args.executionParams,
    metaTxParams,
  );
  const signer = new MetaTransactionSigner(publicClient, ownerWallet, account, sepolia);
  return signer.signMetaTransactionWithWallet(unsigned);
}

async function governedTransfer(token: Address, to: Address, amount: bigint) {
  const calldata = encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, amount] });
  const signed = await signAsOwner({
    handlerSelector: GUARD_CONTROLLER_FUNCTION_SELECTORS.REQUEST_AND_APPROVE_EXECUTION_SELECTOR,
    operationType: ERC20_TRANSFER_OPERATION,
    target: token,
    executionSelector: EngineBlox.ERC20_TRANSFER_SELECTOR,
    executionParams: `0x${calldata.slice(10)}` as Hex,
    gasLimit: 300_000n,
  });
  const guard = new GuardController(publicClient, broadcasterWallet, account, sepolia);
  return guard.requestAndApproveExecution(signed, { from: broadcaster.address });
}

async function mintAccount(): Promise<Address> {
  const { factory: factoryAddress } = getOfficialBasicMint(network);
  const factory = new BasicFactory(
    publicClient,
    ownerWallet,
    factoryAddress,
    sepolia,
    basicFactorySendGasLimit(network),
  );
  const mint = await factory.cloneBlox(
    {
      initialOwner: owner.address,
      broadcaster: broadcaster.address,
      recovery: env("BLOXCHAIN_RECOVERY_ADDRESS") as Address,
      timeLockPeriodSec: 86_400n,
    },
    { from: owner.address },
  );
  const receipt = await mint.wait();
  const minted = factory.cloneAddressFromReceipt(receipt);
  if (!minted) throw new Error("No account address in the mint receipt");
  await assertOwnedAccount(publicClient, minted, owner.address);
  return minted;
}

async function configure(token: Address): Promise<void> {
  const guardDefs = getOfficialAddress(network, "GuardControllerDefinitions");
  const guardSigned = await signAsOwner({
    handlerSelector: GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_META_SELECTOR,
    operationType: keccak256(toHex("CONTROLLER_CONFIG_BATCH")),
    target: account,
    executionSelector: GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR,
    executionParams: guardConfigBatchExecutionParams(publicClient, guardDefs, [
      {
        actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST,
        data: encodeAddTargetToWhitelist(publicClient, guardDefs, EngineBlox.ERC20_TRANSFER_SELECTOR, token),
      },
    ]),
    gasLimit: GAS_ENVELOPE.guardConfigBatch,
  });
  const guard = new GuardController(publicClient, broadcasterWallet, account, sepolia);
  const guardRes = await guard.guardConfigBatchRequestAndApprove(guardSigned, {
    from: broadcaster.address,
    gas: GAS_ENVELOPE.guardConfigBatch,
  });
  await guard.waitForTransactionAndAssertInner(guardRes);
  console.log("[committee] token allowlisted");

  const rbacDefs = getOfficialAddress(network, "RuntimeRBACDefinitions");
  const handler = [GUARD_CONTROLLER_FUNCTION_SELECTORS.REQUEST_AND_APPROVE_EXECUTION_SELECTOR];
  const grant = (roleHash: Hex, action: TxAction) => ({
    actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
    data: encodeAddFunctionToRole(publicClient, rbacDefs, roleHash, {
      functionSelector: EngineBlox.ERC20_TRANSFER_SELECTOR,
      grantedActionsBitmap: getBitValue(createBitmapFromActions([action])),
      handlerForSelectors: handler,
    }),
  });

  const roleSigned = await signAsOwner({
    handlerSelector: RUNTIME_RBAC_FUNCTION_SELECTORS.ROLE_CONFIG_BATCH_META_SELECTOR,
    operationType: keccak256(toHex("ROLE_CONFIG_BATCH")),
    target: account,
    executionSelector: RUNTIME_RBAC_FUNCTION_SELECTORS.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR,
    executionParams: roleConfigBatchExecutionParams(publicClient, rbacDefs, [
      grant(EngineBlox.OWNER_ROLE, TxAction.SIGN_META_REQUEST_AND_APPROVE),
      grant(EngineBlox.BROADCASTER_ROLE, TxAction.EXECUTE_META_REQUEST_AND_APPROVE),
    ]),
    gasLimit: GAS_ENVELOPE.roleConfigBatch,
  });
  const rbac = new RuntimeRBAC(publicClient, broadcasterWallet, account, sepolia);
  const roleRes = await rbac.roleConfigBatchRequestAndApprove(roleSigned, {
    from: broadcaster.address,
    gas: GAS_ENVELOPE.roleConfigBatch,
  });
  await rbac.waitForTransactionAndAssertInner(roleRes);
  console.log("[committee] roles granted");
}

async function main() {
  const token = env("BLOXCHAIN_TOKEN_ADDRESS") as Address;
  const otherToken = env("BLOXCHAIN_OTHER_TOKEN_ADDRESS") as Address;

  account = (process.env.BLOXCHAIN_ACCOUNT_ADDRESS as Address) || (await mintAccount());
  console.log("[committee] account:", account);

  console.log("[committee] rejected before policy...");
  try {
    await governedTransfer(token, broadcaster.address, 1n);
    console.log("[committee] UNEXPECTED: transfer passed before policy");
  } catch {
    console.log("[committee] rejected as expected (no role / no allowlist)");
  }

  await configure(token);

  console.log("[committee] allowed after policy...");
  const allowed = await governedTransfer(token, broadcaster.address, 1n);
  const guard = new GuardController(publicClient, broadcasterWallet, account, sepolia);
  const receipt = await guard.waitForTransactionAndAssertInner(allowed);
  const outcomes = guard.readInnerOutcomes(receipt);
  if (!outcomes.some((o) => o.statusName === "COMPLETED")) {
    throw new Error("governed transfer did not reach COMPLETED");
  }
  console.log("[committee] allowed transfer COMPLETED");

  console.log("[committee] rejected outside policy (non-allowlisted token)...");
  try {
    await governedTransfer(otherToken, broadcaster.address, 1n);
    console.log("[committee] UNEXPECTED: non-allowlisted token passed");
  } catch {
    console.log("[committee] rejected as expected (TargetNotWhitelisted)");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
