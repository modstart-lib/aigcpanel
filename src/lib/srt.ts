export const formatSRTTime = (ms: number): string => {
    // Work on whole milliseconds: the fractional part of a float second such as
    // 3661.2 can land a hair below the expected value and lose 1 ms when floored.
    const totalMs = Math.round(ms);
    const hours = Math.floor(totalMs / 3600000);
    const minutes = Math.floor((totalMs % 3600000) / 60000);
    const seconds = Math.floor((totalMs % 60000) / 1000);
    const milliseconds = totalMs % 1000;
    return `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${seconds
        .toString()
        .padStart(2, "0")},${milliseconds.toString().padStart(3, "0")}`;
};
