package store

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
)

func TestARepeatedFreezeKeepsItsHours(t *testing.T) {
	paris, err := time.LoadLocation("Europe/Paris")
	assert.NoError(t, err)
	// Every Friday 16:00 to Monday 08:00, Paris time, from 6 March 2026.
	f := Freeze{StartsAt: time.Date(2026, 3, 6, 16, 0, 0, 0, paris), EndsAt: time.Date(2026, 3, 9, 8, 0, 0, 0, paris), RepeatWeeks: 1, TimeZone: "Europe/Paris"}

	// After the change to summer time (29 March), still 16:00 in Paris.
	start, end, ok := f.Next(time.Date(2026, 4, 1, 12, 0, 0, 0, paris))
	assert.True(t, ok)
	assert.Equal(t, time.Date(2026, 4, 3, 16, 0, 0, 0, paris), start.In(paris))
	assert.Equal(t, time.Date(2026, 4, 6, 8, 0, 0, 0, paris), end.In(paris))

	// In force on a Saturday, with the dates of that weekend.
	now := time.Date(2026, 4, 4, 10, 0, 0, 0, paris)
	current, ok := f.At(now)
	assert.True(t, ok)
	assert.Equal(t, start, current.StartsAt)
	_, ok = f.At(time.Date(2026, 4, 8, 10, 0, 0, 0, paris))
	assert.False(t, ok, "not on a Wednesday")

	// Every two weeks, up to a last day.
	f.RepeatWeeks = 2
	until := time.Date(2026, 3, 31, 0, 0, 0, 0, paris)
	f.RepeatUntil = &until
	start, _, ok = f.Next(time.Date(2026, 3, 10, 0, 0, 0, 0, paris))
	assert.True(t, ok)
	assert.Equal(t, time.Date(2026, 3, 20, 16, 0, 0, 0, paris), start.In(paris))
	_, _, ok = f.Next(time.Date(2026, 3, 24, 0, 0, 0, 0, paris))
	assert.False(t, ok, "3 April is after the last day")
}

func TestAFreezeOnceIsOverAfterItsEnd(t *testing.T) {
	f := Freeze{StartsAt: time.Unix(0, 0), EndsAt: time.Unix(60, 0)}
	_, _, ok := f.Next(time.Unix(30, 0))
	assert.True(t, ok)
	_, _, ok = f.Next(time.Unix(60, 0))
	assert.False(t, ok)
}
