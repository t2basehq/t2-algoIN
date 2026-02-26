const testSL = (lowestLow) => {
    const slRaw = lowestLow * 0.99;
    const slFinal = Math.floor(slRaw / 0.05) * 0.05;
    console.log(`Lowest Low: ${lowestLow}, SL Raw: ${slRaw}, SL Final: ${slFinal}, Diff: ${(lowestLow - slFinal).toFixed(2)}`);
};

testSL(171);
testSL(81.95);
testSL(100.00);
testSL(110.75);
